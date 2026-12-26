// The commands of the devices over the v3 contract (docs/rebuild/CONTRACT.md, "Device commands"),
// together with those of the other areas (areaCommands.js, cameraCommands.js, mountCommands.js), for
// the methods of apiService that otherwise ask the ninaAPI. This is the one place that decides between
// the two, before anything is sent: a command that has left is never sent again, neither
// here nor to the old address.
//
// The callers serve both ways, so they get what they know: { Success, StatusCode, Response, Error }.
// Whoever waited for the end of a command does so here too, by following its job.
import { getUrls, setDeviceCommands, simpleGetRequest } from '@/services/api/core';
import { noteEquipmentRequest } from '@/services/api/disconnectIntents';
import { checkPinsPower } from '@/services/pinsPower';
import { apiStore } from '@/store/store';
import { autofocusStopRefusal } from '@/utils/backendErrors';
import { slotForPath } from '@/utils/deviceSlots';
import { AREAS } from './areaCommands';
import {
  cameraCommands,
  CAMERA_SETTINGS,
  pictureCommands,
  readCameraSettings,
  setCameraSetting,
} from './cameraCommands';
import {
  answer,
  answerPicture,
  cancel,
  finish,
  isStarting,
  post,
  put,
  start,
  wasCanceled,
} from './commandRunner';
import liveState from './liveState';
import { livestackCommands } from './livestackOverV3';
import { framingCommands, mountCommands, sequenceCommands } from './mountCommands';
import { readRig, RigCommandError } from './rigCommands';
import rigJobs from './rigJobs';

// A connect may still show up in the topic that long after its answer was lost.
const LOST_CONNECT_MS = 5000;
// Stopping a guider answers when it has stopped, up to 30 s later.
const GUIDER_STOP_TIMEOUT_MS = 45000;

const AUTOFOCUS = 'focuser.autofocus';

async function cancelConnect(topic) {
  if (await cancel(`${topic}.connect`, LOST_CONNECT_MS)) return;
  throw new RigCommandError({ status: 409, message: 'Nothing to cancel' });
}

async function stopAutofocus() {
  if (await cancel(AUTOFOCUS)) return;
  // The answer to the start was lost, or it was refused because of another run. Stopping is harmless,
  // and the old address stops every autofocus, also one that v3 has started.
  const answer = await simpleGetRequest(`${getUrls().API_URL}autofocus/stopp`);
  const message = autofocusStopRefusal(answer);
  if (message !== null) {
    throw new RigCommandError({ status: answer.StatusCode ?? 500, message });
  }
}

// --- Connecting, the same for all devices --------------------------------------

const readDevices = async (topic) => (await readRig(`${topic}/devices`)).devices;

async function rescan(topic) {
  // It may have begun before the driver was changed, and a second one beside it is refused.
  const running = rigJobs.running(`${topic}.rescan`);
  if (running) {
    await rigJobs.follow(`${topic}.rescan`, running).catch((error) => {
      if (error.isObsolete) throw error;
    });
  }
  try {
    await finish(`${topic}/rescan`);
  } catch (error) {
    // NINA cannot search while the device is connected: what it found last is still right then.
    if (error.code !== `${topic}.alreadyConnected`) throw error;
  }
  return readDevices(topic);
}

/** Fresh from the rig: right after connecting the store does not know the device yet. */
async function isConnectedTo(topic, deviceId) {
  if (deviceId === undefined) return true;
  const { topics } = await readRig('state').catch(() => ({}));
  return topics?.[topic]?.DeviceId === deviceId;
}

async function connect(topic, deviceId, config) {
  const store = apiStore();
  const { API_URL } = getUrls();
  const stopIfUnwanted = () => {
    if (config?.connectCancelled?.() || API_URL !== getUrls().API_URL) {
      throw new RigCommandError({ message: 'canceled before it was sent', isCanceled: true });
    }
  };
  if (store.isPINS) {
    await checkPinsPower(store, true);
    stopIfUnwanted();
  }
  const type = `${topic}.connect`;
  // Begun before the app was closed, or by somebody else
  const running = rigJobs.running(type);
  if (running) {
    // One the user has canceled before this attempt: it only has to be over.
    const isOver = wasCanceled(running);
    try {
      await rigJobs.follow(type, running);
      if (await isConnectedTo(topic, deviceId)) return;
      throw new RigCommandError({
        code: `${topic}.alreadyConnected`,
        status: 409,
        message: 'another device was connected',
      });
    } catch (error) {
      if (!isOver || !error.isCanceled) throw error;
      stopIfUnwanted();
    }
  }
  try {
    await finish(`${topic}/connect`, deviceId === undefined ? {} : { deviceId });
  } catch (error) {
    if (error.code !== `${topic}.alreadyConnected`) throw error;
    if (!(await isConnectedTo(topic, deviceId))) throw error;
  }
}

/** The device as it is now, for whoever cannot wait for the topic to change. */
async function readInfo(topic) {
  const info = (await readRig('state')).topics?.[topic];
  if (info && !info.error) return info;
  const { code = `${topic}.unknown`, message = 'not known yet' } = info?.error ?? {};
  throw new RigCommandError({ code, status: 503, message });
}

const CONNECTING = {
  info: (topic) => !liveState.isUnreadable(topic) && (() => readInfo(topic)),
  'list-devices': (topic) => () => readDevices(topic),
  rescan: (topic) => () => rescan(topic),
  connect:
    (topic, { to }, config) =>
    () =>
      connect(topic, to, config),
  'cancel-connect': (topic) => () => cancelConnect(topic),
  disconnect: (topic) => () => finish(`${topic}/disconnect`),
};

// --- Settings only some drivers have -------------------------------------------

const SETTINGS = {
  focuser: [
    'FocuserAlias',
    'BeepOnMove',
    'BeepOnStartup',
    'StallDetection',
    'Heating',
    'HeatingTemperature',
    'MotorSpeed',
    'USBCapacity',
  ],
  filterwheel: ['FilterWheelAlias', 'Speed', 'TurboMode', 'Autorun'],
  camera: CAMERA_SETTINGS,
  guidecamera: CAMERA_SETTINGS,
};

/** The old way takes every value as text; v3 wants the type of the setting. */
function toSettingValue(text, current) {
  if (typeof current === 'boolean') return text === 'true';
  // NaN comes as text.
  if (typeof current === 'number' || current === 'NaN') return Number(text);
  return text;
}

async function writeSetting(topic, name, text) {
  const settings = await readRig(`${topic}/settings`);
  await start(
    `${topic}/settings`,
    { name, value: toSettingValue(text, settings[name]) },
    { method: 'PUT' }
  );
}

const settingsOf = (topic) => ({
  'get-settings': () => () => readRig(`${topic}/settings`),
  'set-setting': ({ settingName, newValue }) =>
    SETTINGS[topic].includes(settingName) && (() => writeSetting(topic, settingName, newValue)),
});

// --- The devices ---------------------------------------------------------------

async function readBacklash() {
  const { Backlash } = await readRig('rotator/settings');
  if (Backlash === undefined) {
    throw new RigCommandError({
      code: 'rotator.notSupported',
      status: 501,
      message: 'no backlash',
    });
  }
  return Backlash;
}

function setSwitch({ index, value }) {
  // The old way counts the switches, v3 calls them by their id.
  const id = apiStore().switchInfo?.WritableSwitches?.[index]?.Id;
  if (id === undefined) return null;
  return () =>
    finish('switch/value', { id, value: Number(value) }, { method: 'PUT' }).catch((error) => {
      // A newer value for the same switch took its place.
      if (!error.isCanceled) throw error;
    });
}

function removeFilter({ filterId }) {
  // The old way goes by the place in the profile, v3 by the position in the wheel.
  const filters = apiStore().profileInfo?.FilterWheelSettings?.FilterWheelFilters;
  const filter = filters?.[filterId]?.Position;
  return filter === undefined ? null : post('filterwheel/remove-filter', { filter });
}

/**
 * Opening, closing or parking. Asked for once more while it runs, there is nothing left to do. The
 * plugin is only busy with one that really runs: after a stop it accepts a new one.
 */
const moveDome = (path) => async () => {
  try {
    return await start(path);
  } catch (error) {
    if (error.code !== 'dome.busy' || !rigJobs.running(path.replace('/', '.'))) throw error;
  }
};

/** One of the angles or the heater of a flat panel, which the old way reads and writes one by one. */
async function readPanelSetting(name) {
  const settings = await readRig('flatdevice/settings');
  if (settings[name] === undefined) {
    throw new RigCommandError({
      code: 'flatdevice.notSupported',
      status: 501,
      message: `no ${name}`,
    });
  }
  return settings[name];
}
const panelSetting = (action, name, param) => ({
  [`get-${action}`]: () => () => readPanelSetting(name),
  [`set-${action}`]: (values) => put('flatdevice/settings', { name, value: Number(values[param]) }),
});

async function readGuideHistory({ after }) {
  const { session, Steps, ...history } = await readRig(
    `guider/history${after ? `?after=${after}` : ''}`
  );
  return {
    ...history,
    Session: session,
    Steps: Steps.map(({ id, ...step }) => ({ Id: id, ...step })),
  };
}

const camera = (topic) => ({
  ...cameraCommands(topic),
  'get-settings': () => () => readCameraSettings(topic),
  'set-setting': (values) =>
    setCameraSetting(topic, values) ?? settingsOf(topic)['set-setting'](values),
});

// By topic and the action of the old way. An entry gets the values and returns what carries the
// command out, or nothing if v3 has no such command: it takes the old way then.
const COMMANDS = {
  filterwheel: {
    'change-filter': ({ filterId }) =>
      post('filterwheel/change-filter', { filter: Number(filterId) }),
    'add-filter': () => post('filterwheel/add-filter'),
    'remove-filter': removeFilter,
    'send-command': ({ command }) => command === 'Calibrate' && post('filterwheel/calibrate'),
    ...settingsOf('filterwheel'),
  },
  focuser: {
    move: ({ position }) => post('focuser/move', { position: Number(position) }),
    'stop-move': () => post('focuser/stop'),
    reverse: ({ value }) => put('focuser/reverse', { enabled: value === 'true' }),
    maxstep: ({ position }) => put('focuser/max-step', { maxStep: Number(position) }),
    'send-command': ({ command }) =>
      ({
        ClearStall: post('focuser/clear-stall'),
        ResetPosition: post('focuser/reset-position'),
      })[command],
    ...settingsOf('focuser'),
    'autofocus-start': () => post('focuser/autofocus'),
    'last-af': () => !liveState.isGivenUp && (() => readRig('focuser/last-report')),
    // One that v3 did not start is no job: the old address knows whom to ask.
    'autofocus-stopp': () => (rigJobs.running(AUTOFOCUS) || isStarting(AUTOFOCUS)) && stopAutofocus,
  },
  rotator: {
    move: ({ position }) => post('rotator/move', { position: Number(position) }),
    'move-mechanical': ({ position }) =>
      post('rotator/move-mechanical', { position: Number(position) }),
    'stop-move': () => post('rotator/stop'),
    reverse: ({ reverseDirection }) =>
      put('rotator/reverse', { enabled: reverseDirection === 'true' }),
    'reset-position': () => post('rotator/reset-position'),
    'get-backlash': () => readBacklash,
    'set-backlash': ({ angle }) =>
      put('rotator/settings', { name: 'Backlash', value: Number(angle) }),
  },
  dome: {
    open: () => moveDome('dome/open'),
    close: () => moveDome('dome/close'),
    park: () => moveDome('dome/park'),
    home: () => post('dome/home'),
    sync: () => post('dome/sync'),
    stop: () => () => start('dome/stop'),
    slew: ({ azimuth, waitToFinish }) => {
      const command = ['dome/slew', { azimuth: Number(azimuth) }];
      return waitToFinish === 'true' ? () => finish(...command) : post(...command);
    },
    'set-follow':
      ({ enabled }) =>
      () =>
        finish('dome/following', { enabled: enabled === 'true' }, { method: 'PUT' }),
  },
  switch: { set: setSwitch },
  camera: camera('camera'),
  guidecamera: camera('guidecamera'),
  flatdevice: {
    'set-light': ({ on }) => put('flatdevice/light', { enabled: String(on) === 'true' }),
    'set-cover': ({ closed }) =>
      post(String(closed) === 'true' ? 'flatdevice/close' : 'flatdevice/open'),
    'set-brightness': ({ brightness }) =>
      put('flatdevice/brightness', { brightness: Number(brightness) }),
    ...panelSetting('heater', 'HeaterPower', 'power'),
    ...panelSetting('openposition', 'OpenPositionAngle', 'angle'),
    ...panelSetting('closedposition', 'ClosePositionAngle', 'angle'),
    'get-currentposition': () => () => readPanelSetting('CurrentPositionAngle'),
  },
  guider: {
    // The callers wait until it guides.
    start:
      ({ calibrate }) =>
      () =>
        finish('guider/start', { calibrate: String(calibrate) === 'true' }),
    stop: () => () => start('guider/stop', {}, { timeout: GUIDER_STOP_TIMEOUT_MS }),
    graph: () => () => readRig('guider/graph'),
    'clear-graph': () => post('guider/clear-graph'),
    history: (values) => () => readGuideHistory(values),
  },
  mount: mountCommands,
  framing: framingCommands,
  livestack: livestackCommands,
  sequence: sequenceCommands,
  ...AREAS,
};

/**
 * @param {string} topic or area, 'picture' for what is answered like by axios
 * @param {string} action as in the address of the old way, with its query
 * @param {object} [params] more of the query
 * @param {object} [config] axios config of the old way
 * @returns {Promise<object>|null} null if the command has to take the old way
 */
function sendOverV3(topic, action, params, config) {
  if (!liveState.takesCommands(topic)) return null;
  const [name, query] = action.split('?');
  const values = { ...Object.fromEntries(new URLSearchParams(query)), ...params };
  if (topic === 'picture') {
    const load = pictureCommands[name](values);
    return load ? answerPicture(`images/${name}`, load) : null;
  }
  const connecting = slotForPath(topic) && CONNECTING[name];
  const work = connecting?.(topic, values, config) ?? COMMANDS[topic]?.[name]?.(values) ?? null;
  if (!work) return null;
  const request = answer(`${topic}/${name}`, work, config);
  noteEquipmentRequest(`/equipment/${topic}/${name}`, request);
  return request;
}

setDeviceCommands(sendOverV3);
