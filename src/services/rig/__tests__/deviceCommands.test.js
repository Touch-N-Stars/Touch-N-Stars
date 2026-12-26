// The commands of the devices: which way they take, what the rig gets, what the callers get back,
// and that none is ever sent twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';
import { createFakeRig, fixture, settle } from '../../../test-helpers/fakeRig.js';

installBrowserGlobals();

const { default: axios } = await import('axios');
const { rawHttp } = await import('@/services/api/core');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useToastStore } = await import('@/store/toastStore');
const { default: apiService } = await import('@/services/apiService');
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { takeDisconnectIntent } = await import('@/services/api/disconnectIntents');
const { connectProfileDevice, cancelDeviceConnect } = await import('@/utils/deviceConnection');
const { INDI_MANUAL_WHEEL_DRIVER, MANUAL_FILTER_WHEEL_ID, redirectManualFilterWheel } =
  await import('@/utils/equipmentDevices');
const { selectFilter } = await import('@/components/filterwheel/selectFilter');
const { useDeviceProblemStore } = await import('@/store/deviceProblemStore');
const { PowerBlocked } = await import('@/services/pinsPower');
const { isAppBackgrounded } = await import('@/utils/appLifecycle');
const { autofocusStartRefusal, autofocusStopRefusal } = await import('@/utils/backendErrors');
const { default: liveState } = await import('../liveState.js');
const { default: rigClient } = await import('../rigClient.js');
const { default: rigJobs, JOB_POLL_MS, MAX_MISSES } = await import('../rigJobs.js');

freshPinia();
const store = apiStore();
const settings = useSettingsStore();
const toasts = useToastStore();

const JOB = 'b1f0c2d4e6a8-1';
const started = { status: 202, data: { jobId: JOB } };
const job = (type, state = 'running', more = {}) => ({ id: JOB, type, state, ...more });
const failed = (type, code, message = 'for the log') =>
  job(type, 'failed', { error: { code, message } });
const noAnswer = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

let sessions = 0;
/**
 * @param {(request: object) => object} [onRequest] { status, data } of the rig, or throws
 */
function setup(t, { mode = 'v3', onRequest = () => ({ status: 200, data: {} }), topics } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1800000000000 });
  Object.assign(settings.connection, { ip: `rig${++sessions}`, port: 5000 });
  settings.rigConnectionMode = mode;
  Object.assign(store, { apiPort: 1888, isPINS: false, closeErrorModal: true });
  isAppBackgrounded.value = false;
  toasts.newMessage = false;
  const shown = [];
  t.mock.method(toasts, 'showToast', (toast) => shown.push(toast));
  const session = `session${sessions}`;
  const state = (more = {}) => ({ session, topics: { jobs: [], ...topics }, ...more });
  const rig = {
    // What v3 got, { method, path, body }, and the old addresses
    requests: [],
    old: [],
    shown,
    session,
    onRequest,
    jobs: (...jobs) => liveState.change('jobs', jobs),
    /** The complete state is read, as after a resume or while the socket is down. */
    read: (jobs, more) => liveState.replace(state({ topics: { jobs }, ...more })),
    paths: () => rig.requests.map(({ method, path }) => `${method} ${path}`),
    async wait(ms) {
      for (let passed = 0; passed < ms; passed += 500) {
        t.mock.timers.tick(500);
        await settle();
      }
    },
  };
  t.mock.method(rawHttp, 'request', async ({ method, url, data }) => {
    const { pathname, host } = new URL(url);
    const request = { method, path: pathname, body: data, host };
    rig.requests.push(request);
    const answer = await rig.onRequest(request);
    if (answer.status >= 400) {
      throw Object.assign(new Error(`HTTP ${answer.status}`), { response: answer });
    }
    return answer;
  });
  t.mock.method(axios, 'get', async (url) => {
    rig.old.push(new URL(url).pathname + new URL(url).search);
    return { data: { Success: true, Response: 'old' } };
  });
  liveState.forget();
  if (mode !== 'legacy') liveState.replace(state());
  t.after(() => liveState.forget());
  return rig;
}

/** Whether a promise is still open, and what came of it. */
function watch(promise) {
  const seen = { isOpen: true };
  promise.then(
    (value) => Object.assign(seen, { isOpen: false, value }),
    (error) => Object.assign(seen, { isOpen: false, error })
  );
  return seen;
}

store.switchInfo = {
  WritableSwitches: [
    { Id: 0, Value: 1 },
    { Id: 1, Value: 40 },
  ],
};
store.profileInfo = {
  FilterWheelSettings: { FilterWheelFilters: [{ Position: 1 }, { Position: 0 }] },
};

// Fixture, how the app sends it, and the job somebody waits for
const COMMANDS = [
  ['camera.connect', () => apiService.cameraAction('connect?to=Simulator'), 'camera.connect'],
  ['camera.connectChosen', () => apiService.cameraAction('connect'), 'camera.connect'],
  ['camera.disconnect', () => apiService.cameraAction('disconnect'), 'camera.disconnect'],
  ['filterwheel.changeFilter', () => apiService.changeFilter(1)],
  ['filterwheel.addFilter', () => apiService.filterAction('add-filter')],
  // The place in the profile, where the filter with position 1 comes first
  ['filterwheel.removeFilter', () => apiService.removeFilter('0')],
  ['filterwheel.calibrate', () => apiService.filterAction('send-command?command=Calibrate')],
  ['focuser.move', () => apiService.moveFocuser(12500)],
  ['focuser.stop', () => apiService.focusAction('stop-move')],
  ['focuser.autofocus', () => apiService.focuserAfAction('start')],
  ['focuser.reverse', () => apiPinsService.focuserAction('reverse?value=true')],
  ['focuser.maxStep', () => apiPinsService.focuserAction('maxstep?position=60000')],
  ['focuser.clearStall', () => apiService.focusAction('send-command?command=ClearStall')],
  ['focuser.resetPosition', () => apiService.focusAction('send-command?command=ResetPosition')],
  ['rotator.move', () => apiService.moveRotator(90.5)],
  ['rotator.moveMechanical', () => apiService.moveMechanicalRotator('120.25')],
  ['rotator.stop', () => apiService.rotatorAction('stop-move')],
  ['rotator.reverse', () => apiService.rotatorAction('reverse?reverseDirection=true')],
  ['rotator.resetPosition', () => apiService.rotatorAction('reset-position')],
  ['dome.open', () => apiService.domeAction('open')],
  ['dome.close', () => apiService.domeAction('close')],
  ['dome.slew', () => apiService.domeAction('slew?waitToFinish=true&azimuth=180.5'), 'dome.slew'],
  ['dome.park', () => apiService.domeAction('park')],
  ['dome.home', () => apiService.domeAction('home')],
  ['dome.sync', () => apiService.domeAction('sync')],
  ['dome.following', () => apiService.domeAction('set-follow?enabled=false'), 'dome.follow'],
  ['dome.stop', () => apiService.domeAction('stop')],
  ['switch.value', () => apiService.setSwitch(1, '60'), 'switch.set'],
];

test('every command has the address, the method and the body of the contract', async (t) => {
  let answer;
  const rig = setup(t, { onRequest: () => answer });
  for (const [name, send, waitsFor] of COMMANDS) {
    const { method, path, body, status, answer: data } = fixture(`commands/${name}.json`);
    answer = { status, data };
    const result = watch(send());
    // At once, not after some other question
    assert.equal(rig.requests.length, 1, name);
    await settle();
    const sent = rig.requests.pop();
    assert.deepEqual([sent.method, sent.path], [method, path], name);
    assert.deepEqual({ ...sent.body, requestId: '' }, { ...body, requestId: '' }, name);
    assert.equal(result.isOpen, Boolean(waitsFor), name);
    if (waitsFor) {
      rig.jobs(job(waitsFor));
      await settle();
      assert.equal(result.isOpen, true, name);
      rig.jobs(job(waitsFor, 'succeeded'));
      await settle();
    }
    assert.deepEqual([result.value?.Success, result.value?.Error], [true, ''], name);
    assert.equal(rig.requests.length, 0, name);
    rig.jobs();
  }
  assert.deepEqual([rig.old, rig.shown], [[], []]);
});

test('other modes and rigs without v3 commands keep the old way', async (t) => {
  const rig = setup(t, { mode: 'legacy' });
  const sendAll = async () => {
    for (const [, send] of COMMANDS) await send();
    await apiService.cameraAction('list-devices');
    await apiService.cameraAction('rescan');
    await apiService.cameraCancelConnect();
    await apiService.focuserAfAction('stopp');
    return rig.old.splice(0);
  };
  const expected = await sendAll();
  assert.equal(expected.length, COMMANDS.length + 4);
  for (const path of [
    '/v2/api/equipment/camera/connect?to=Simulator',
    '/v2/api/equipment/focuser/stop-move',
    '/api/autofocus/start',
    '/api/autofocus/stopp',
  ]) {
    assert.ok(expected.includes(path), path);
  }

  settings.rigConnectionMode = 'compare';
  rig.read([]);
  assert.deepEqual(await sendAll(), expected);
  settings.rigConnectionMode = 'v3';
  liveState.forget();
  // Nothing is known of this rig yet, or its plugin has no jobs
  settings.connection.ip += 'x';
  assert.deepEqual(await sendAll(), expected);
  liveState.replace({ session: 'x', topics: {} });
  assert.deepEqual(await sendAll(), expected);
  // An older plugin was installed
  rig.read([]);
  liveState.release({ hasNoV3: true });
  assert.deepEqual(await sendAll(), expected);
  assert.deepEqual(rig.requests, []);
});

test('what the contract does not have keeps the old way', async (t) => {
  const rig = setup(t);
  await apiService.cameraAction('info');
  await apiService.focusAction('info');
  await apiService.cameraAction('abort-exposure');
  await apiService.cameraAction('set-setting?settingName=Fan&newValue=1');
  await apiService.guiderAction('stop');
  await apiService.mountAction('park');
  await apiService.flatdeviceAction('info');
  await apiService.focusAction('set-setting?settingName=Unknown&newValue=1');
  await apiService.focusAction('send-command?command=Unknown');
  // A capability this rig does not have
  await apiService.guideCameraAction('list-devices');
  assert.deepEqual([rig.old.length, rig.requests.length], [10, 0]);
  rig.read([], { capabilities: { guideCamera: true } });
  rig.onRequest = () => ({ status: 200, data: { devices: [] } });
  await apiService.guideCameraAction('list-devices');
  assert.deepEqual(rig.paths(), ['GET /api/v3/guidecamera/devices']);
});

test('a refusal says why and is not sent again', async (t) => {
  let answer;
  const rig = setup(t, { onRequest: () => answer });
  const refuse = (status, name) => {
    answer = { status, data: fixture(`errors/${name}.json`) };
  };
  refuse(409, 'focuser.notConnected');
  assert.deepEqual(await apiService.moveFocuser(1), {
    Success: false,
    Type: 'API',
    Response: '',
    StatusCode: 409,
    ErrorCode: 'focuser.notConnected',
    Error: 'Focuser is not connected.',
  });
  refuse(409, 'focuser.busy');
  const refusal = autofocusStartRefusal(await apiService.focuserAfAction('start'));
  assert.equal(refusal, 'Focuser is in use right now.');
  refuse(409, 'dome.shutterClosing');
  assert.match((await apiService.domeAction('slew?azimuth=1')).Error, /shutter is closing/);
  // What only the driver can say
  refuse(500, 'focuser.failed');
  assert.equal((await apiService.focusAction('stop-move')).Error, 'driver gone');
  // The old way shows this status itself, unless the caller does.
  assert.deepEqual(rig.shown, []);
  refuse(501, 'focuser.notSupported');
  await apiService.rotatorAction('reset-position');
  await apiService.rotatorAction('reset-position', { suppressErrorToast: true });
  assert.equal(rig.shown.length, 1);
  assert.equal(rig.requests.length, 6);
  assert.deepEqual(rig.old, []);
});

test('without an answer a command is neither repeated nor sent to the old address', async (t) => {
  const rig = setup(t, {
    onRequest: () => {
      throw noAnswer();
    },
  });
  for (const [name, send] of COMMANDS) {
    const result = watch(send());
    await rig.wait(20000);
    assert.equal(rig.requests.splice(0).length, 1, name);
    assert.deepEqual([result.value.Success, result.value.StatusCode], [false, 500], name);
    assert.match(result.value.Error, /^Connection failed:/, name);
  }
  assert.deepEqual(rig.old, []);
});

test('a job that ends before the answer arrives is not missed', async (t) => {
  let release;
  const rig = setup(t, { onRequest: () => new Promise((resolve) => (release = resolve)) });
  const slew = watch(apiService.domeAction('slew?waitToFinish=true&azimuth=1'));
  rig.jobs(job('dome.slew', 'succeeded', { result: { azimuth: 1 } }));
  release(started);
  await settle();
  assert.deepEqual(slew.value.Response, { azimuth: 1 });
  assert.equal(rig.requests.length, 1);
});

test('a job that failed, timed out or was canceled', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const run = async (send, end) => {
    const result = watch(send());
    await settle();
    rig.jobs(end);
    await settle();
    rig.jobs();
    return result.value;
  };
  const slew = () => apiService.domeAction('slew?waitToFinish=true&azimuth=1');
  const setSwitch = () => apiService.setSwitch(0, 1);
  let result = await run(slew, failed('dome.slew', 'dome.notReached'));
  assert.deepEqual([result.StatusCode, result.Error], [500, 'Dome did not reach its target.']);
  result = await run(slew, failed('dome.slew', 'dome.timeout'));
  assert.equal(result.Error, 'Dome did not finish in time.');
  // By the stop button: no failure to be told about
  result = await run(slew, job('dome.slew', 'canceled'));
  assert.deepEqual([result.Success, result.StatusCode], [false, 499]);
  // Replaced by a newer value
  assert.equal((await run(setSwitch, job('switch.set', 'canceled'))).Success, true);
  assert.deepEqual(rig.shown, []);

  const connect = () => apiService.cameraAction('connect');
  result = await run(connect, failed('camera.connect', 'camera.connectFailed', 'no power'));
  assert.deepEqual([result.StatusCode, result.Error], [400, 'no power']);
  assert.equal(rig.shown.length, 1);
});

test('the failure of a job nobody waits for is shown once', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const isNews = async (...jobs) => {
    rig.jobs(...jobs);
    rig.jobs(...jobs);
    await settle();
    return rig.shown.splice(0).map(({ title, message }) => `${title}: ${message}`);
  };
  assert.deepEqual(await isNews(job('focuser.move')), []);
  assert.deepEqual(await isNews(failed('focuser.move', 'focuser.notReached')), [
    'Focuser move failed: Focuser did not reach its target.',
  ]);
  const second = { id: 'b1f0c2d4e6a8-2' };
  assert.deepEqual(await isNews({ ...failed('dome.close', 'dome.mountNotParked'), ...second }), [
    'Closing the dome shutter failed: The mount is not parked, so the dome shutter was not moved.',
  ]);
  // The topic `autofocus` tells this one.
  const run = { ...failed('focuser.autofocus', 'focuser.autofocusFailed'), id: 'b1f0c2d4e6a8-3' };
  assert.deepEqual(await isNews(run), []);
  const early = { ...failed('focuser.autofocus', 'camera.notConnected'), id: 'b1f0c2d4e6a8-4' };
  assert.deepEqual(await isNews(early), ['Autofocus failed: Camera is not connected.']);
  assert.deepEqual(await isNews(job('focuser.move', 'canceled'), early), []);
  // Reopened: known. Another session: what ended before the app was there is no news.
  liveState.forget();
  rig.read([failed('focuser.move', 'focuser.notReached'), early]);
  liveState.replace({ session: 'later', topics: { jobs: [failed('dome.open', 'dome.unsafe')] } });
  await settle();
  assert.deepEqual(rig.shown, []);
});

test('without the topic the job itself is asked, until nobody answers any more', async (t) => {
  let answer = started;
  const rig = setup(t, {
    onRequest: () => {
      if (!answer) throw noAnswer();
      return answer;
    },
  });
  const slew = () => apiService.domeAction('slew?waitToFinish=true&azimuth=1');
  let result = watch(slew());
  await settle();
  liveState.suspend();
  answer = { status: 200, data: job('dome.slew') };
  await rig.wait(JOB_POLL_MS * 2);
  assert.equal(result.isOpen, true);
  answer = { status: 200, data: job('dome.slew', 'succeeded') };
  await rig.wait(JOB_POLL_MS);
  assert.equal(result.value.Success, true);
  assert.deepEqual(rig.paths(), [
    'POST /api/v3/dome/slew',
    ...Array(3).fill(`GET /api/v3/jobs/${JOB}`),
  ]);

  // While the state is read and shows the job, there is no need for it.
  rig.requests.length = 0;
  answer = started;
  result = watch(slew());
  await settle();
  liveState.suspend();
  rig.read([job('dome.slew')]);
  await rig.wait(JOB_POLL_MS * 3);
  assert.equal(rig.requests.length, 1);
  liveState.release();
  answer = null;
  await rig.wait(JOB_POLL_MS * (MAX_MISSES - 1));
  // A phone that sleeps asks nothing and gives up nothing.
  isAppBackgrounded.value = true;
  await rig.wait(JOB_POLL_MS * 20);
  assert.equal(result.isOpen, true);
  isAppBackgrounded.value = false;
  await rig.wait(JOB_POLL_MS);
  assert.match(result.value.Error, /^Connection failed:/);
  assert.equal(rig.paths().filter((path) => path.startsWith('POST')).length, 1);
  // Nobody waits any longer: nothing is asked.
  const { length } = rig.requests;
  await rig.wait(JOB_POLL_MS * 3);
  assert.equal(rig.requests.length, length);
});

test('a new session or another rig ends the waiting without a failure', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const run = async (meanwhile) => {
    const result = watch(apiService.cameraAction('connect?to=a'));
    await settle();
    assert.equal(result.isOpen, true);
    await meanwhile();
    await settle();
    assert.equal(result.value.StatusCode, 499);
    assert.equal(rig.paths().filter((path) => path.startsWith('POST')).length, 1);
    rig.requests.length = 0;
    rig.read([]);
  };
  await run(() => liveState.replace({ session: 'next', topics: { jobs: [] } }));
  // Restarted while the app was in the background: the job is unknown, its session as well.
  await run(async () => {
    liveState.forget();
    rig.onRequest = () => ({ status: 404, data: fixture('errors/jobs.notFound.json') });
    await rig.wait(JOB_POLL_MS);
  });
  rig.onRequest = () => started;
  await run(async () => {
    settings.connection.ip = 'other';
    await rig.wait(JOB_POLL_MS);
  });
  assert.equal(rigJobs.running('camera.connect'), undefined);
  assert.deepEqual([rig.old, rig.shown], [[], []]);
});

test('closed and opened again in between: the same job is waited for', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const result = watch(apiService.cameraAction('connect?to=a'));
  await settle();
  liveState.forget();
  await rig.wait(1000);
  rig.read([job('camera.connect')]);
  rig.jobs(job('camera.connect', 'succeeded'));
  await settle();
  assert.equal(result.value.Success, true);
  assert.equal(rig.requests.length, 1);
});

test('a stop goes out at once, whatever else is under way, also during an outage', async (t) => {
  const open = [];
  const rig = setup(t, {
    onRequest: ({ path }) =>
      path.endsWith('/stop')
        ? { status: 200, data: {} }
        : new Promise((resolve) => open.push(() => resolve(started))),
  });
  const slew = watch(apiService.domeAction('slew?waitToFinish=true&azimuth=1'));
  apiService.moveFocuser(5);
  // Neither the slew nor the move has been answered.
  assert.equal((await apiService.domeAction('stop')).Success, true);
  assert.equal((await apiService.focusAction('stop-move')).Success, true);
  open.forEach((answer) => answer());
  rig.jobs(job('dome.slew'));
  await settle();
  assert.equal((await apiService.domeAction('stop')).Success, true);
  assert.equal(rig.paths().filter((path) => path === 'POST /api/v3/dome/stop').length, 2);
  assert.equal(slew.isOpen, true);
  rig.jobs(job('dome.slew', 'canceled'));
  await settle();
  assert.equal(slew.value.StatusCode, 499);

  for (const lose of [
    () => liveState.suspend(),
    () => liveState.release(),
    () => liveState.forget(),
  ]) {
    rig.read([job('focuser.move')]);
    lose();
    assert.equal((await apiService.focusAction('stop-move')).Success, true);
  }
  assert.equal(rig.paths().filter((path) => path === 'POST /api/v3/focuser/stop').length, 4);
  assert.deepEqual(rig.old, []);
});

test('canceling an autofocus', async (t) => {
  let release;
  const rig = setup(t, {
    onRequest: ({ method }) =>
      method === 'DELETE'
        ? { status: 200, data: {} }
        : new Promise((resolve) => (release = () => resolve(started))),
  });
  const stop = async () => autofocusStopRefusal(await apiService.focuserAfAction('stopp'));
  // One of the plan, or none: v3 has nothing to cancel, the old address decides as today.
  assert.equal(await stop(), null);
  assert.deepEqual([rig.old.splice(0), rig.requests], [['/api/autofocus/stopp'], []]);

  // Before the start has been answered
  apiService.focuserAfAction('start');
  const stopping = watch(stop());
  await settle();
  assert.equal(rig.requests.length, 1);
  release();
  await settle();
  assert.equal(stopping.isOpen, false);
  assert.deepEqual(rig.paths(), ['POST /api/v3/focuser/autofocus', `DELETE /api/v3/jobs/${JOB}`]);
  assert.equal(rig.requests[1].body, undefined);

  // The topic is ahead of an answer that hangs.
  rig.jobs(job('focuser.autofocus', 'canceled'));
  rig.jobs();
  rig.requests.length = 0;
  apiService.focuserAfAction('start');
  const early = watch(stop());
  await settle();
  assert.equal(rig.requests.length, 1);
  rig.jobs(job('focuser.autofocus'));
  await settle();
  assert.deepEqual([early.isOpen, rig.paths().at(-1)], [false, `DELETE /api/v3/jobs/${JOB}`]);
  rig.requests.length = 0;
  assert.equal(await stop(), null);
  assert.deepEqual(rig.paths(), [`DELETE /api/v3/jobs/${JOB}`]);
  rig.requests.length = 1;

  // Found in the topic after the app was opened again; over in the meantime
  liveState.forget();
  rig.read([job('focuser.autofocus')]);
  rig.onRequest = () => ({ status: 404, data: fixture('errors/jobs.notFound.json') });
  assert.equal(await stop(), null);
  assert.equal(rig.requests.length, 2);
  assert.deepEqual(rig.old, []);
});

test('a stop when the answer to the start was lost', async (t) => {
  let lose;
  const rig = setup(t, {
    onRequest: ({ method }) =>
      method === 'DELETE'
        ? { status: 200, data: {} }
        : new Promise((resolve, reject) => (lose = () => reject(noAnswer()))),
  });
  // The old address stops an autofocus of v3 too. The start is not sent again.
  for (const isEarly of [true, false]) {
    apiService.focuserAfAction('start');
    if (!isEarly) lose();
    if (!isEarly) await settle();
    const stopping = watch(apiService.focuserAfAction('stopp'));
    if (isEarly) lose();
    await rig.wait(1000);
    assert.equal(autofocusStopRefusal(stopping.value), null);
    assert.deepEqual(rig.old.splice(0), ['/api/autofocus/stopp']);
    assert.deepEqual(rig.paths(), ['POST /api/v3/focuser/autofocus']);
    rig.requests.length = 0;
  }

  // A connect may still show up.
  const connect = () => {
    apiService.cameraAction('connect?to=a');
    const canceling = watch(apiService.cameraCancelConnect());
    lose();
    return canceling;
  };
  let canceling = connect();
  await rig.wait(2000);
  assert.equal(canceling.isOpen, true);
  rig.jobs(job('camera.connect'));
  await settle();
  assert.equal(canceling.value.Success, true);
  assert.deepEqual(rig.paths(), ['POST /api/v3/camera/connect', `DELETE /api/v3/jobs/${JOB}`]);
  rig.jobs();
  canceling = connect();
  await rig.wait(6000);
  assert.equal(canceling.value.StatusCode, 409);

  // Never the job of another rig
  rig.requests.length = 0;
  canceling = connect();
  settings.connection.ip = 'elsewhere';
  rig.read([job('camera.connect')]);
  await rig.wait(6000);
  assert.equal(canceling.value.StatusCode, 499);
  assert.equal(rig.requests.length, 1);
  assert.deepEqual(rig.old, []);
});

test('opening or closing the dome once more while it does so already', async (t) => {
  let answer = started;
  const rig = setup(t, {
    onRequest: ({ path }) => (path.endsWith('/stop') ? { status: 200, data: {} } : answer),
  });
  const busy = { status: 409, data: { code: 'dome.busy', message: 'dome.close is running' } };
  const send = async (action) => (await apiService.domeAction(action)).Success;
  assert.equal(await send('close'), true);
  answer = busy;
  assert.equal(await send('close'), true);
  rig.jobs(job('dome.close'));
  assert.equal(await send('close'), true);
  assert.equal(await send('open'), false);
  assert.equal(rig.requests.length, 4);
  // A topic that failed knows of nothing that runs.
  rig.jobs(job('dome.close'));
  liveState.change('jobs', { error: { code: 'jobs.readFailed', message: 'x' } });
  assert.equal(await send('close'), false);
  assert.deepEqual(rig.old, []);
});

test('a jobs topic that fails: a followed job is asked for, and can be canceled', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const connecting = watch(apiService.cameraAction('connect?to=a'));
  await settle();
  rig.jobs(job('camera.connect'));
  liveState.change('jobs', { error: { code: 'jobs.readFailed', message: 'x' } });
  assert.equal(rigJobs.running('camera.connect'), JOB);
  rig.onRequest = () => ({ status: 200, data: job('camera.connect', 'succeeded') });
  await rig.wait(JOB_POLL_MS);
  assert.equal(connecting.value.Success, true);
  assert.equal(rigJobs.running('camera.connect'), undefined);
});

test('searching again returns the new list, also beside another search or a connected device', async (t) => {
  const { answer: list } = fixture('commands/camera.devices.json');
  const rig = setup(t, {
    onRequest: ({ method }) => (method === 'GET' ? { status: 200, data: list } : started),
  });
  let scan = watch(apiService.cameraAction('rescan'));
  await settle();
  rig.jobs(job('camera.rescan', 'succeeded'));
  await settle();
  assert.deepEqual(scan.value.Response, list.devices);
  assert.deepEqual(rig.paths(), ['POST /api/v3/camera/rescan', 'GET /api/v3/camera/devices']);

  rig.requests.length = 0;
  rig.jobs(job('camera.rescan', 'running', { id: 'b1f0c2d4e6a8-0' }));
  scan = watch(apiService.cameraAction('rescan'));
  await settle();
  assert.equal(rig.requests.length, 0);
  rig.jobs(failed('camera.rescan', 'camera.timeout'), {
    ...job('camera.rescan', 'canceled'),
    id: 'b1f0c2d4e6a8-0',
  });
  await settle();
  assert.equal(rig.requests.length, 1);
  assert.equal(scan.value.Error, 'Camera did not finish in time.');

  rig.onRequest = ({ method }) =>
    method === 'GET'
      ? { status: 200, data: list }
      : { status: 409, data: fixture('errors/camera.alreadyConnected.json') };
  assert.deepEqual((await apiService.cameraAction('rescan')).Response, list.devices);
  assert.deepEqual((await apiService.cameraAction('list-devices')).Response, list.devices);
});

test('connecting what is connected or connecting already', async (t) => {
  const refused = { status: 409, data: fixture('errors/camera.alreadyConnected.json') };
  const rig = setup(t, { onRequest: () => refused });
  let connected = 'a';
  rig.onRequest = ({ method }) =>
    method === 'GET'
      ? { status: 200, data: { topics: { camera: { DeviceId: connected } } } }
      : refused;
  assert.equal((await apiService.cameraAction('connect')).Success, true);
  assert.equal((await apiService.cameraAction('connect?to=a')).Success, true);
  assert.equal((await apiService.cameraAction('connect?to=b')).StatusCode, 409);
  // Begun before the app was closed
  rig.requests.length = 0;
  rig.read([job('camera.connect')]);
  const result = watch(apiService.cameraAction('connect'));
  await settle();
  assert.equal(result.isOpen, true);
  rig.jobs(job('camera.connect', 'succeeded'));
  await settle();
  assert.deepEqual([result.value.Success, rig.requests.length], [true, 0]);

  // With a device: what counts is which one is connected in the end.
  const id = 'b1f0c2d4e6a8-9';
  const join = async (deviceId, end) => {
    rig.jobs(job('camera.connect', 'running', { id }));
    const joined = watch(apiService.cameraAction(`connect?to=${deviceId}`));
    await settle();
    assert.deepEqual([joined.isOpen, rig.requests.length], [true, 0]);
    connected = 'b';
    rig.jobs(end);
    await settle();
    return joined.value;
  };
  assert.equal((await join('b', job('camera.connect', 'succeeded', { id }))).Success, true);
  assert.deepEqual(rig.paths(), ['GET /api/v3/state']);
  rig.requests.length = 0;
  const other = await join('a', job('camera.connect', 'succeeded', { id }));
  assert.deepEqual([other.StatusCode, other.ErrorCode], [409, 'camera.alreadyConnected']);
  rig.requests.length = 0;
  // Canceled by somebody while this attempt was waiting for it
  assert.equal((await join('b', job('camera.connect', 'canceled', { id }))).StatusCode, 499);
  assert.equal(rig.requests.length, 0);

  // Canceled before this attempt: that one is only waited for.
  rig.jobs(job('camera.connect'));
  rig.onRequest = ({ method }) => (method === 'DELETE' ? { status: 200, data: {} } : started);
  await apiService.cameraCancelConnect();
  const next = watch(apiService.cameraAction('connect?to=b'));
  await settle();
  assert.equal(rig.requests.length, 1);
  rig.jobs({ ...job('camera.connect', 'canceled') });
  await settle();
  assert.equal(rig.paths().at(-1), 'POST /api/v3/camera/connect');
  assert.equal(next.isOpen, false);
});

test('a refused filter change says so and shows the real filter again', async (t) => {
  let answer = { status: 409, data: { code: 'filterwheel.busy', message: 'for the log' } };
  const rig = setup(t, { onRequest: () => answer });
  store.filterInfo = { SelectedFilter: { Id: 2 } };
  store.filterNr = 1;
  await selectFilter();
  assert.equal(store.filterNr, 2);
  assert.deepEqual(
    rig.shown.map(({ title, message }) => [title, message]),
    [['Filter change failed', 'Filterwheel is in use right now.']]
  );
  // Another choice was made before the refusal came.
  store.filterNr = 1;
  const first = selectFilter();
  store.filterNr = 3;
  await first;
  assert.equal(store.filterNr, 3);
  rig.shown.length = 0;
  answer = started;
  await selectFilter();
  assert.deepEqual([store.filterNr, rig.shown.length, rig.requests.length], [3, 0, 3]);
});

test('the manual filter wheel of INDI is recognized in a list of v3', async (t) => {
  const device = { Id: 'Manual Filter', Category: 'INDI', DriverInfo: INDI_MANUAL_WHEEL_DRIVER };
  const plain = { Id: 'Other', Category: 'ZWO', DriverInfo: '' };
  const rig = setup(t, {
    onRequest: () => ({ status: 200, data: { devices: [plain, device] } }),
  });
  const written = [];
  t.mock.method(apiService, 'profileChangeValue', async (...change) => {
    written.push(change);
    return { Success: true };
  });
  t.mock.method(store, 'fetchProfilInfos', async () => {});
  const list = (await apiService.filterAction('list-devices')).Response;
  assert.equal(await redirectManualFilterWheel(list[0]), null);
  assert.deepEqual(written, []);
  assert.equal(await redirectManualFilterWheel(list[1]), MANUAL_FILTER_WHEEL_ID);
  assert.deepEqual(written, [
    ['FilterWheelSettings-IndiDriver', 'None'],
    ['FilterWheelSettings-Id', MANUAL_FILTER_WHEEL_ID],
  ]);
  assert.deepEqual(rig.paths(), Array(2).fill('GET /api/v3/filterwheel/devices'));
});

test('a connect attempt: failure, cancel and disconnect as the app records them', async (t) => {
  const rig = setup(t, {
    onRequest: ({ method }) => (method === 'POST' ? started : { status: 200, data: {} }),
  });
  const problems = useDeviceProblemStore();
  problems.reset();
  const attempt = () => watch(connectProfileDevice('focusAction'));
  let result = attempt();
  await settle();
  rig.jobs(failed('focuser.connect', 'focuser.connectFailed', 'port in use'));
  await settle();
  assert.equal(result.error.message, 'port in use');
  assert.deepEqual(
    [problems.problemOf('focusAction').kind, problems.problemOf('focusAction').detail],
    ['failed', 'port in use']
  );
  // The help at the device says it.
  assert.deepEqual(rig.shown, []);

  problems.reset();
  rig.jobs();
  result = attempt();
  await settle();
  await cancelDeviceConnect('focusAction');
  assert.equal(rig.paths().at(-1), `DELETE /api/v3/jobs/${JOB}`);
  rig.jobs(job('focuser.connect', 'canceled'));
  await settle();
  assert.equal(result.value.status, 'cancelled');
  assert.equal(problems.problemOf('focusAction'), null);
  const nothing = await apiService.focusCancelConnect();
  assert.deepEqual([nothing.Success, nothing.StatusCode], [false, 409]);

  rig.jobs();
  takeDisconnectIntent('focusAction');
  const disconnecting = watch(apiService.focusAction('disconnect'));
  await settle();
  rig.jobs(job('focuser.disconnect', 'succeeded'));
  await settle();
  assert.equal(disconnecting.value.Success, true);
  assert.equal(takeDisconnectIntent('focusAction'), true);
  assert.deepEqual(rig.old, []);
});

test('on PINS nothing is connected while the power is bad or once it was canceled', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  store.isPINS = true;
  store.pinsFaults = { underVoltage: false, usbOverCurrent: false };
  t.after(() => (store.isPINS = false));
  let power = { underVoltage: true };
  t.mock.method(axios, 'get', async () => ({ data: power }));
  await assert.rejects(apiService.cameraAction('connect'), PowerBlocked);
  power = { underVoltage: false };
  const canceled = await apiService.cameraAction('connect', { connectCancelled: () => true });
  assert.equal(canceled.StatusCode, 499);
  assert.deepEqual(rig.requests, []);
  apiService.cameraAction('connect');
  await settle();
  assert.deepEqual(rig.paths(), ['POST /api/v3/camera/connect']);
});

test('driver settings keep the type the driver gives them', async (t) => {
  const { answer: settingsOfDriver } = fixture('commands/focuser.settings.json');
  const current = { ...settingsOfDriver, FocuserAlias: 'one', MotorSpeed: 0, Heating: false };
  const rig = setup(t, {
    onRequest: ({ method }) => ({ status: 200, data: method === 'GET' ? current : {} }),
  });
  assert.deepEqual((await apiService.focusAction('get-settings')).Response, current);
  const expected = fixture('commands/focuser.setSetting.json');
  for (const [name, text, value] of [
    ['HeatingTemperature', '25', 25],
    ['MotorSpeed', '1', 1],
    ['BeepOnMove', 'false', false],
    ['Heating', 'true', true],
    ['FocuserAlias', '12%20%26%203', '12 & 3'],
  ]) {
    await apiService.focusAction(`set-setting?settingName=${name}&newValue=${text}`);
    const { method, path, body } = rig.requests.at(-1);
    assert.deepEqual([method, path], [expected.method, expected.path]);
    assert.deepEqual([body.name, body.value], [name, value]);
  }
  rig.onRequest = () => ({ status: 200, data: { Backlash: 0.5 } });
  assert.equal((await apiService.getRotatorBacklash()).Response, 0.5);
  await apiService.setRotatorBacklash(0.25);
  assert.deepEqual(
    [rig.paths().at(-1), rig.requests.at(-1).body.value],
    ['PUT /api/v3/rotator/settings', 0.25]
  );
  rig.onRequest = () => ({ status: 200, data: {} });
  assert.equal((await apiService.getRotatorBacklash()).StatusCode, 501);
  assert.deepEqual(rig.old, []);
});

test('through the real connection: the socket dies, the state is read, the job ends', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const server = createFakeRig(t, rawHttp);
  liveState.forget();
  rigClient.connect();
  t.after(() => rigClient.disconnect());
  await settle();
  await server.accept();
  const result = watch(apiService.domeAction('slew?waitToFinish=true&azimuth=1'));
  await settle();
  server.topics = { ...server.topics, jobs: [job('dome.slew')] };
  server.socket.close();
  await rig.wait(2500);
  assert.equal(result.isOpen, true);
  server.topics = { ...server.topics, jobs: [job('dome.slew', 'succeeded')] };
  await rig.wait(2500);
  assert.equal(result.value.Success, true);
  assert.equal(rig.requests.length, 1);
});
