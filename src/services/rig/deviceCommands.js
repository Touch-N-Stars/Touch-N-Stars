// The commands of the devices over the v3 contract (docs/rebuild/CONTRACT.md, "Device commands"),
// for the methods of apiService that otherwise ask the ninaAPI. This is the one place that decides
// between the two, before anything is sent: a command that has left is never sent again, neither
// here nor to the old address.
//
// The callers serve both ways, so they get what they know: { Success, StatusCode, Response, Error }.
// Whoever waited for the end of a command does so here too, by following its job.
import { getUrls, setDeviceCommands, simpleGetRequest } from '@/services/api/core';
import { noteEquipmentRequest } from '@/services/api/disconnectIntents';
import { checkPinsPower } from '@/services/pinsPower';
import { apiStore } from '@/store/store';
import { autofocusStopRefusal } from '@/utils/backendErrors';
import { showToast } from '@/utils/errorHandler';
import { createStructuredLog } from '@/utils/logger';
import { rigErrorText } from './errorTexts';
import liveState from './liveState';
import { readRig, RigCommandError, sendCommand } from './rigCommands';
import rigJobs from './rigJobs';

// The last commands of the app whose job is not known, by its type: { url, request, isLost }. Either
// there is no answer yet, or it was lost and the command may be carried out all the same.
const starts = new Map();
// Ids of the jobs this app has canceled. They can go on for a while.
const canceled = new Set();
// A connect may still show up in the topic that long after its answer was lost.
const LOST_CONNECT_MS = 5000;
// Longer than any answer takes
const ANSWER_MS = 30000;

const AUTOFOCUS = 'focuser.autofocus';

const typeOf = (path) => path.replace('/', '.');
const isLost = ({ status, isObsolete }) => !status && !isObsolete;

/** Sends a command, once. Resolves to the answer, { jobId } if it goes on as a job. */
function start(path, body, method = 'POST') {
  const request = sendCommand(path, body, { method });
  // Only those are looked up whose job is named like the address.
  const type = typeOf(path);
  const begun = { url: getUrls().API_URL, request, isLost: false };
  starts.set(type, begun);
  const forget = () => starts.get(type) === begun && starts.delete(type);
  request.then(
    (answer) => {
      forget();
      if (answer?.jobId) rigJobs.started(type, answer.jobId);
    },
    (error) => {
      if (isLost(error)) begun.isLost = true;
      else forget();
    }
  );
  return request;
}

/** Sends a command and waits until its job has ended. */
async function finish(path, ...rest) {
  const { jobId } = await start(path, ...rest);
  return rigJobs.follow(typeOf(path), jobId);
}

const post = (path, body) => () => start(path, body);
const put = (path, body) => () => start(path, body, 'PUT');

/**
 * The job of a type that is to be canceled, from whoever knows it first: the topic, or the answer to
 * its start, which can hang while the job runs.
 */
async function findJob(type, lostMs) {
  const id = rigJobs.running(type);
  const begun = starts.get(type);
  const { API_URL } = getUrls();
  if (id || begun?.url !== API_URL) return id;
  const answered = begun.request.then(
    ({ jobId }) => jobId,
    (error) => (isLost(error) ? rigJobs.appears(type, lostMs) : undefined)
  );
  const found = await Promise.race([rigJobs.appears(type, ANSWER_MS), answered]);
  if (API_URL === getUrls().API_URL) return found;
  throw new RigCommandError({ message: 'another rig was chosen', isObsolete: true });
}

/** @returns {Promise<boolean>} false if there is nothing to cancel */
async function cancel(type, lostMs = 0) {
  const id = await findJob(type, lostMs);
  if (!id) return false;
  canceled.add(id);
  try {
    await sendCommand(`jobs/${encodeURIComponent(id)}`, undefined, { method: 'DELETE' });
  } catch (error) {
    // Over long ago
    if (error.status !== 404) throw error;
  }
  return true;
}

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
    const isOver = canceled.has(running);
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

const CONNECTING = {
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
  await start(`${topic}/settings`, { name, value: toSettingValue(text, settings[name]) }, 'PUT');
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
    finish('switch/value', { id, value: Number(value) }, 'PUT').catch((error) => {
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
    if (error.code !== 'dome.busy' || !rigJobs.running(typeOf(path))) throw error;
  }
};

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
    // One that v3 did not start is no job: the old address knows whom to ask.
    'autofocus-stopp': () => (rigJobs.running(AUTOFOCUS) || starts.has(AUTOFOCUS)) && stopAutofocus,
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
        finish('dome/following', { enabled: enabled === 'true' }, 'PUT'),
  },
  switch: { set: setSwitch },
};

// --- The answers of the old way ------------------------------------------------

const REQUEST_CANCELED = 499;

function toFailure(error) {
  const { code, status, message } = error;
  const failure = { Success: false, Type: 'API', Response: '' };
  // Nothing is known about it, or somebody wanted it: no failure of the device. isBackendRefusal()
  // knows this status from the requests the app gives up itself.
  if (error.isObsolete || error.isAborted || error.isCanceled) {
    return { ...failure, StatusCode: REQUEST_CANCELED, Error: message };
  }
  // The wording of failedRequestData(), by which deviceConnection.js knows it
  if (!code && !status) {
    return { ...failure, StatusCode: 500, Error: `Connection failed: ${message}` };
  }
  return {
    ...failure,
    ErrorCode: code,
    StatusCode: status ?? (code?.endsWith('.connectFailed') ? 400 : 500),
    Error: rigErrorText({ code: code ?? undefined, message }),
  };
}

/** Logs a failure, and shows those the interceptor of the old way shows, see errorHandler.js. */
function report(name, { StatusCode, Error }, { code, message }, config) {
  createStructuredLog('ERROR', 'API', {
    method: 'V3',
    url: name,
    status: StatusCode,
    message,
    extra: { serverErrorCode: code },
  });
  if (![400, 501].includes(StatusCode) || config?.suppressErrorToast) return;
  showToast({
    type: 'info',
    title: `API Status ${StatusCode}`,
    message: Error,
    cacheKey: `API_${StatusCode}_${name}_${Error}`,
  });
}

async function answer(name, work, config) {
  try {
    const Response = (await work()) ?? '';
    return { Success: true, StatusCode: 200, Response, Error: '', Type: 'API' };
  } catch (error) {
    // E.g. PowerBlocked, which the callers know
    if (!(error instanceof RigCommandError)) throw error;
    const failure = toFailure(error);
    if (failure.StatusCode !== REQUEST_CANCELED) report(name, failure, error, config);
    return failure;
  }
}

/**
 * @param {string} topic
 * @param {string} action as in the address of the old way, with its query
 * @param {object} [params] more of the query
 * @param {object} [config] axios config of the old way
 * @returns {Promise<object>|null} null if the command has to take the old way
 */
function sendOverV3(topic, action, params, config) {
  if (!liveState.takesCommands(topic)) return null;
  const [name, query] = action.split('?');
  const values = { ...Object.fromEntries(new URLSearchParams(query)), ...params };
  const work =
    CONNECTING[name]?.(topic, values, config) ?? COMMANDS[topic]?.[name]?.(values) ?? null;
  if (!work) return null;
  const request = answer(`${topic}/${name}`, work, config);
  noteEquipmentRequest(`/equipment/${topic}/${name}`, request);
  return request;
}

setDeviceCommands(sendOverV3);
