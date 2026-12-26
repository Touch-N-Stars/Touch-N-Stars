import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';
import { apiFailure } from '../../../test-helpers/apiFailure.js';
import { createFakeRig, fixture, settle } from '../../../test-helpers/fakeRig.js';

installBrowserGlobals();

const { nextTick } = await import('vue');
const { rawHttp } = await import('@/services/api/core');
const { default: apiService } = await import('@/services/apiService');
const { default: channelService } = await import('@/services/rig/legacy/websocketChannelSocket');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useCameraStore } = await import('@/store/cameraStore');
const { useDeviceProblemStore } = await import('@/store/deviceProblemStore');
const { useSecureObservatoryStore } = await import('@/store/secureObservatoryStore');
const { START_OVER_MS } = await import('../rigClient.js');
const { default: liveState, TOPICS } = await import('../liveState.js');
const { DEVICE_SLOTS, slotForPath } = await import('@/utils/deviceSlots');
const { differences, TopicComparison, MOVING_SAMPLES, MAX_REPORTS, SUMMARY_MS } =
  await import('../topicComparison.js');

// One Pinia for the file: core.js keeps the first one it sees.
freshPinia();
const store = apiStore();
const settingsStore = useSettingsStore();

const V3 = fixture('topics/camera.connected.nina.json');
const DISCONNECTED = fixture('topics/camera.disconnected.nina.json');
// The same camera as the ninaAPI describes it: local time, never a battery (CONTRACT.md), and nothing about a ramp
const NINA_API = {
  ...V3,
  ExposureEndTime: '2026-12-25T22:30:15.5+01:00',
  HasBattery: false,
};
delete NINA_API.TempChangeRunning;
const history = (...events) => ({
  Success: true,
  Response: events.map((Event, minute) => ({
    Event,
    Time: new Date(Date.UTC(2026, 11, 25, 20, minute)).toISOString(),
  })),
});
const CONNECTED = history('CAMERA-CONNECTED');
const GONE = history('CAMERA-CONNECTED', 'CAMERA-DISCONNECTED');
const BACK = history('CAMERA-CONNECTED', 'CAMERA-DISCONNECTED', 'CAMERA-CONNECTED');

let profileCounter = 0;

// The whole poll cycle against a backend with both contracts.
function setup(t, mode) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const logged = [];
  t.mock.method(console, 'error', () => {});
  for (const method of ['log', 'warn']) {
    t.mock.method(console, method, (...args) => logged.push(args.join(' ')));
  }

  const backend = {
    camera: NINA_API,
    history: CONNECTED,
    profile: {
      Id: `profile-${++profileCounter}`,
      CameraSettings: { Id: 'cam', Temperature: -10, CoolingDuration: 5 },
    },
    cameraRequests: 0,
    commands: [],
  };
  const answer = (Response) => ({ Success: true, Response });
  const stubs = {
    fetchTnsPluginVersion: async () => ({ version: '1.6.4.0' }),
    fetchApiPort: async () => ({ data: 1888 }),
    fetchApiVersion: async () => answer('2.2.14.0'),
    fetchPinsVersion: async () => ({}),
    probeSequenceEditorSupport: async () => true,
    getEventHistory: async () => backend.history,
    profileAction: async () => answer(backend.profile),
    cameraAction: async () => {
      backend.cameraRequests += 1;
      return answer(structuredClone(backend.camera));
    },
    getSetting: async () => answer({ Value: JSON.stringify({ cool: true, dewHeater: false }) }),
    stopCameraWarming: async () => answer(''),
    startCameraCooling: async (...args) => {
      backend.commands.push(args);
      return answer('');
    },
  };
  for (const [name, stub] of Object.entries(stubs)) t.mock.method(apiService, name, stub);
  t.mock.method(channelService, 'isWebSocketConnected', () => true);
  t.mock.method(channelService, 'checkStaleness', () => {});
  t.mock.method(settingsStore, 'loadAllBackendSettings', () => {});

  store.clearAllStates();
  useCameraStore().resetCaptureState();
  useDeviceProblemStore().reset();
  useSecureObservatoryStore().supported = false;
  settingsStore.connection.ip = '10.0.0.5';
  settingsStore.connection.port = 5000;
  settingsStore.rigConnectionMode = mode;
  t.after(() => store.clearAllStates());

  const rig = createFakeRig(t, rawHttp);
  rig.topics = { camera: V3 };
  return {
    rig,
    backend,
    logged,
    compared: () =>
      logged.filter((l) => l.startsWith('[Rig compare]') && !l.includes('never compared')),
    async cycle(times = 1) {
      for (let i = 0; i < times; i++) {
        await store.fetchAllInfos();
        await settle();
      }
    },
    // The event history is read every 15 s, or at once when a connect event arrives.
    async event(newHistory) {
      backend.history = newHistory;
      await store.handleWebSocketMessage({ Response: { Event: newHistory.Response.at(-1).Event } });
      await nextTick();
      await settle();
    },
  };
}

async function start(env) {
  await env.cycle();
  await env.rig.accept();
}

// --- v3 mode --------------------------------------------------------------------------------------

test('legacy: the poll cycle asks the ninaAPI and nothing else', async (t) => {
  const { rig, backend, cycle } = setup(t, 'legacy');
  await cycle(3);
  assert.equal(rig.requests.length, 0);
  assert.equal(rig.sockets.length, 0);
  assert.equal(backend.cameraRequests, 3);
  assert.deepEqual(store.cameraInfo, NINA_API);
});

test('v3: the polling skips exactly what the plugin delivers', async (t) => {
  const env = setup(t, 'v3');
  t.mock.method(apiService, 'mountAction', async () => ({
    Success: true,
    Response: { Connected: true, Name: 'mount' },
  }));
  env.backend.history = history('CAMERA-CONNECTED', 'MOUNT-CONNECTED');
  await start(env);
  assert.deepEqual(store.cameraInfo, V3);
  const before = env.backend.cameraRequests;
  const mountBefore = apiService.mountAction.mock.callCount();
  await env.cycle(3);
  await store.refreshDeviceInfo('camera');
  assert.equal(env.backend.cameraRequests, before);
  assert.equal(apiService.mountAction.mock.callCount(), mountBefore + 3);
  assert.equal(store.mountInfo.Name, 'mount');
  assert.deepEqual(env.compared(), []);
});

test('v3 fails: the next poll cycle takes over, and hands back when v3 returns', async (t) => {
  const env = setup(t, 'v3');
  await start(env);
  const shown = [];
  const { stop } = await import('vue').then(({ watch }) => ({
    stop: watch(
      () => store.cameraInfo,
      (info) => shown.push([info.Connected, info.Temperature]),
      { flush: 'sync' }
    ),
  }));
  t.after(stop);

  env.rig.stateFails = 0;
  env.rig.socket.emitClose();
  await settle();
  env.backend.camera = { ...NINA_API, Temperature: 1 };
  await env.cycle();
  assert.equal(store.cameraInfo.Temperature, 1);

  env.rig.stateFails = null;
  env.rig.topics = { camera: { ...V3, Temperature: 2 } };
  t.mock.timers.tick(START_OVER_MS);
  await settle();
  await env.rig.accept();
  assert.equal(store.cameraInfo.Temperature, 2);
  const requests = env.backend.cameraRequests;
  await env.cycle();
  assert.equal(env.backend.cameraRequests, requests);
  assert.deepEqual(shown, [
    [true, 1],
    [true, 2],
  ]);
});

test('an answer of the ninaAPI that was under way does not win over v3', async (t) => {
  const env = setup(t, 'v3');
  let answer;
  apiService.cameraAction.mock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = () => resolve({ Success: true, Response: { ...NINA_API, Temperature: 99 } });
      })
  );
  const cycle = store.fetchAllInfos();
  await settle();
  await env.rig.accept();
  answer();
  await cycle;
  assert.equal(store.cameraInfo.Temperature, V3.Temperature);
});

test('a topic with an error is unknown, not disconnected: the polling delivers it', async (t) => {
  const env = setup(t, 'v3');
  await start(env);
  env.rig.changeCamera(fixture('topics/camera.error.json'));
  assert.deepEqual(store.cameraInfo, V3, 'the last value stays');
  assert.equal(store.isCameraConnected, true);
  assert.equal(liveState.owns('cameraInfo'), false);

  env.backend.camera = { ...NINA_API, Temperature: 1 };
  await env.cycle();
  assert.equal(store.cameraInfo.Temperature, 1);

  env.rig.changeCamera({ ...V3, Temperature: 2 });
  assert.equal(store.cameraInfo.Temperature, 2);
  assert.equal(liveState.owns('cameraInfo'), true);
});

test('an error that lasts is logged once, also while the state is read every 2 s', async (t) => {
  const env = setup(t, 'v3');
  env.rig.topics = { camera: fixture('topics/camera.error.json') };
  await start(env);
  env.rig.socket.emitClose();
  for (let i = 0; i < 5; i++) {
    t.mock.timers.tick(2000);
    await settle();
  }
  assert.ok(env.rig.count('/state') > 4);
  assert.equal(env.logged.filter((line) => line.includes('camera.readFailed')).length, 1);
});

test('a topic the state does not contain stays with the polling', async (t) => {
  const env = setup(t, 'v3');
  env.rig.topics = {};
  await start(env);
  const requests = env.backend.cameraRequests;
  await env.cycle();
  assert.equal(env.backend.cameraRequests, requests + 1);
  assert.deepEqual(store.cameraInfo, NINA_API);
});

test('switched by hand while running: v3 shows its value with the next cycle, legacy polls', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  env.rig.changeCamera({ ...V3, Temperature: 2 });
  settingsStore.rigConnectionMode = 'v3';
  await env.cycle();
  assert.equal(store.cameraInfo.Temperature, 2);
  settingsStore.rigConnectionMode = 'legacy';
  await env.cycle();
  assert.equal(store.cameraInfo.Temperature, NINA_API.Temperature);
});

// --- side effects that hang on the event history and the polled info --------------------------------

test('v3: the topic decides whether the device counts as connected', async (t) => {
  const env = setup(t, 'v3');
  await start(env);

  // The event overtakes the topic.
  await env.event(GONE);
  assert.equal(store.isCameraConnected, true);
  env.rig.changeCamera(fixture('topics/camera.disconnected.nina.json'));
  await settle();
  assert.equal(store.isCameraConnected, false);
  assert.deepEqual(store.cameraInfo, { Connected: false, IsExposing: false });

  // Now the topic is first, with the very same content as before the disconnect.
  env.rig.changeCamera(V3);
  await settle();
  assert.equal(store.isCameraConnected, true);
  assert.deepEqual(store.cameraInfo, V3);
});

for (const mode of ['legacy', 'v3']) {
  test(`${mode}: a connect starts the automatic cooling once`, async (t) => {
    const env = setup(t, mode);
    const warm = { CoolerOn: false, Temperature: 15, TemperatureSetPoint: 15, TargetTemp: 15 };
    env.backend.camera = { ...NINA_API, ...warm };
    const connected = { ...V3, ...warm, TempChangeRunning: false };
    env.rig.topics = { camera: DISCONNECTED };
    env.backend.history = GONE;
    await env.cycle();
    if (mode === 'v3') await env.rig.accept();
    await env.event(GONE);
    assert.deepEqual(env.backend.commands, []);

    if (mode === 'v3') env.rig.changeCamera(connected);
    await env.event(BACK);
    await env.cycle(2);
    await nextTick();
    await settle();
    assert.deepEqual(env.backend.commands, [[-10, 5]]);
  });

  test(`${mode}: a camera connected before the event history began is not a new one`, async (t) => {
    const env = setup(t, mode);
    env.rig.topics = { camera: { ...V3, CoolerOn: false, TempChangeRunning: false } };
    env.backend.camera = { ...NINA_API, CoolerOn: false };
    env.backend.history = { Success: true, Response: [] };
    await env.cycle();
    if (mode === 'v3') await env.rig.accept();
    await env.cycle(3);
    assert.equal(store.isCameraConnected, mode === 'v3');
    assert.deepEqual(env.backend.commands, []);
  });

  test(`${mode}: a dropped device is a problem until it is connected again`, async (t) => {
    const env = setup(t, mode);
    const problems = useDeviceProblemStore();
    await env.cycle();
    if (mode === 'v3') await env.rig.accept();
    await env.cycle();

    if (mode === 'v3') env.rig.changeCamera(DISCONNECTED);
    await env.event(GONE);
    assert.equal(problems.problemOf('cameraAction')?.kind, 'lost');
    await env.cycle();
    assert.equal(problems.problemOf('cameraAction')?.kind, 'lost');

    if (mode === 'v3') env.rig.changeCamera(V3);
    await env.event(BACK);
    await env.cycle();
    assert.equal(problems.problemOf('cameraAction'), null);
  });
}

// --- comparison mode --------------------------------------------------------------------------------

test('compare: the polling is shown, a lasting difference is logged with its end', async (t) => {
  const env = setup(t, 'compare');
  env.rig.topics = { camera: { ...V3, Gain: 120 } };
  await start(env);
  assert.deepEqual(store.cameraInfo, NINA_API);
  const requests = env.backend.cameraRequests;
  await env.cycle();
  assert.deepEqual(env.compared(), [], 'one sample is not enough');
  await env.cycle(5);
  assert.deepEqual(env.compared(), ['[Rig compare] camera.Gain: v3 120, polling 100']);
  assert.deepEqual(store.cameraInfo, NINA_API);
  assert.equal(env.backend.cameraRequests, requests + 6);

  // Neither a reconnect nor a restarted plugin repeats it.
  env.rig.socket.emitClose();
  t.mock.timers.tick(START_OVER_MS);
  await settle();
  await env.rig.accept();
  await env.cycle(3);
  env.rig.session = 'restarted';
  env.rig.heartbeat();
  await settle();
  await env.cycle(3);
  assert.equal(env.compared().length, 1);

  env.rig.changeCamera({ ...V3 }, { lost: true });
  t.mock.timers.tick(2000);
  await settle();
  await env.cycle();
  assert.deepEqual(env.compared().slice(1), [
    '[Rig compare] camera.Gain: same again after 12 samples',
  ]);

  store.clearAllStates();
  assert.deepEqual(env.compared().slice(2), [
    '[Rig compare] camera summary: 13 compared; skipped: v3 not connected 1x; ' +
      'different: Gain 12x',
  ]);
});

test('compare: the summary says why nothing was compared', async (t) => {
  const env = setup(t, 'compare');
  await env.cycle(2);
  await env.rig.accept();
  await env.cycle(3);
  apiService.cameraAction.mock.mockImplementationOnce(async () => apiFailure(500));
  await env.cycle();
  env.rig.changeCamera(fixture('topics/camera.error.json'));
  await env.cycle(4);
  await env.event(GONE);
  env.rig.changeCamera(fixture('topics/camera.disconnected.nina.json'));
  await env.cycle(5);
  store.clearAllStates();
  assert.equal(env.compared().length, 1);
  assert.match(
    env.compared()[0],
    /camera summary: 3 compared; 5 with the device disconnected; skipped: v3 not connected 2x, polling failed 1x, topic missing or failed 4x; different: none$/
  );
  store.clearAllStates();
  assert.equal(env.compared().length, 1, 'nothing to say about nothing');
});

test('compare: an answer without content is skipped', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  liveState.compare({ cameraResponse: { Success: true, Response: null } });
  store.clearAllStates();
  assert.match(env.compared()[0], /polling failed 1x/);
});

test('compare: a poll cycle after ten minutes logs the summary', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  await env.cycle();
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + SUMMARY_MS);
  await env.cycle();
  assert.match(env.compared()[0], /camera summary: 2 compared/);
});

test('compare: a disconnected device says nothing about its other fields', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  env.rig.changeCamera({ ...V3, Gain: 120 });
  await env.cycle(2);
  await env.event(GONE);
  env.rig.changeCamera(fixture('topics/camera.disconnected.nina.json'));
  await env.cycle(2);
  assert.equal(env.compared().length, 1, 'Gain is not the same again');
});

test('compare: a failing comparison costs nothing the user sees', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  t.mock.method(liveState, 'compare', () => {
    throw new Error('broken');
  });
  const noted = t.mock.method(store, 'noteConnectedDevices', () => {});
  env.backend.camera = { ...NINA_API, Temperature: 1 };
  await env.cycle();
  assert.equal(store.cameraInfo.Temperature, 1);
  assert.equal(noted.mock.callCount(), 1);
});

test('compare: passing, expected and small differences are not logged', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  await env.cycle(3);
  // One moment apart, then the same again; another one later
  for (const Gain of [120, 100, 120, 100]) {
    env.rig.changeCamera({ ...V3, Gain });
    await env.cycle();
  }
  env.rig.changeCamera({ ...V3, Temperature: V3.Temperature + 0.3 });
  await env.cycle(3);
  assert.deepEqual(env.compared(), []);
});

test('compare: how far the moving values of the camera may be apart', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  const limits = { Temperature: 0.5, CoolerPower: 5, Battery: 1 };
  for (const [field, limit] of Object.entries(limits)) {
    env.backend.camera = { ...NINA_API, [field]: 50 };
    env.rig.changeCamera({ ...V3, [field]: 50 + limit });
    await env.cycle(2);
    assert.deepEqual(env.compared(), [], field);
    env.rig.changeCamera({ ...V3, [field]: 50 + limit * 1.1 });
    await env.cycle(2);
    assert.match(env.compared()[0], new RegExp(`camera.${field}: v3`));
    env.logged.length = 0;
    env.backend.camera = NINA_API;
    env.rig.changeCamera(V3);
    await env.cycle();
    env.logged.length = 0;
  }
});

test('compare: samples count in a row only while both sides have a value', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  env.rig.changeCamera({ ...V3, Gain: 120 });
  await env.cycle();
  apiService.cameraAction.mock.mockImplementationOnce(async () => apiFailure(500));
  await env.cycle();
  await env.cycle();
  env.rig.changeCamera(fixture('topics/camera.error.json'));
  await env.cycle();
  env.rig.changeCamera({ ...V3, Gain: 120 });
  await env.cycle();
  assert.deepEqual(env.compared(), []);
});

test('compare: a camera only v3 knows as connected is logged', async (t) => {
  const env = setup(t, 'compare');
  env.backend.history = GONE;
  await start(env);
  await env.cycle(3);
  assert.deepEqual(env.compared(), ['[Rig compare] camera.Connected: v3 true, polling false']);
});

test('a moving value that stays off is logged, one that catches up is not', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const comparison = new TopicComparison();
  const rules = { tolerance: { Position: 5 } };
  const run = (offset, samples) => {
    for (let i = 0; i < samples; i++) {
      comparison.sample('focuser', { Position: i * 100 + offset }, { Position: i * 100 }, rules);
    }
  };
  run(50, MOVING_SAMPLES - 1);
  run(0, 1);
  run(50, MOVING_SAMPLES - 1);
  assert.equal(warn.mock.callCount(), 0);
  run(50, 1);
  assert.equal(warn.mock.callCount(), 1);
});

test('differences look into objects and lists; null, missing and times are understood', () => {
  const rules = {
    times: { 'Site.Time': 0 },
    tolerance: { 'Site.RA': 0.1 },
    ignore: ['Site.Secret'],
  };
  const ours = { Site: { RA: 1, Time: '2026-12-25T21:00:00Z', Secret: 1 }, Modes: [{ X: 1 }] };
  const theirs = {
    Site: { RA: 1.05, Time: '2026-12-25T22:00:00.000+01:00', Secret: 2, Empty: null },
    Modes: [{ X: 2 }],
  };
  assert.deepEqual([...differences(ours, theirs, rules).keys()], ['Modes.0.X']);
  assert.deepEqual([...differences({ A: [1] }, { A: [1, 2] }).keys()], ['A']);
  assert.deepEqual([...differences({ A: 'NaN' }, { A: 1 }).keys()], ['A']);
  assert.deepEqual([...differences({ A: 5 }, { A: '05:00:00' }).keys()], ['A']);
});

// --- what the log of a comparison shows -------------------------------------------------------------

function compareTopic(t, rules) {
  t.mock.timers.enable({ apis: ['Date'] });
  const lines = [];
  for (const method of ['log', 'warn']) {
    t.mock.method(console, method, (line) => lines.push(line.replace('[Rig compare] ', '')));
  }
  const comparison = new TopicComparison();
  return {
    lines,
    comparison,
    // One sample every 2 s; both sides as functions of the sample's number
    run(samples, ours, theirs) {
      for (let i = 0; i < samples; i++) {
        t.mock.timers.tick(2000);
        comparison.sample('camera', ours(i), theirs(i), rules);
        comparison.summarizeIfDue();
      }
    },
  };
}
const always = (data) => () => data;

test('a summary every ten minutes, not a line per cycle', (t) => {
  const { lines, run } = compareTopic(t);
  run(3 * (SUMMARY_MS / 2000) + 3, always({ Gain: 1 }), always({ Gain: 2 }));
  assert.equal(lines.length, 4);
  assert.equal(lines[0], 'camera.Gain: v3 1, polling 2');
  for (const line of lines.slice(1)) {
    assert.match(line, /^camera summary: 301 compared; skipped: none; different: Gain 301x$/);
  }
});

test('a field that matched in between is logged again, with the end of the first time', (t) => {
  const { lines, run } = compareTopic(t);
  run(4, always({ Gain: 120 }), always({ Gain: 100 }));
  run(1, always({ Gain: 100 }), always({ Gain: 100 }));
  run(4, always({ Gain: 500 }), always({ Gain: 100 }));
  assert.deepEqual(lines, [
    'camera.Gain: v3 120, polling 100',
    'camera.Gain: same again after 4 samples',
    'camera.Gain: v3 500, polling 100',
  ]);
});

test('a difference that comes and goes does not fill the log, but is counted', (t) => {
  const { lines, run, comparison } = compareTopic(t);
  run(200, (i) => ({ Gain: i % 4 < 2 ? 1 : 2 }), always({ Gain: 2 }));
  comparison.finish();
  assert.equal(lines.length, 2 * MAX_REPORTS + 1);
  assert.match(lines.at(-1), /different: Gain 100x/);
});

test('after a disconnect everything is logged afresh', (t) => {
  const { lines, run, comparison } = compareTopic(t);
  for (let i = 0; i < 2; i++) {
    run(2, always({ Gain: 1 }), always({ Gain: 2 }));
    comparison.finish();
  }
  assert.equal(lines.filter((line) => line.startsWith('camera.Gain')).length, 2);
});

test('one side is off in every other sample: only the summary shows it', (t) => {
  const { lines, run, comparison } = compareTopic(t);
  run(100, (i) => ({ IsExposing: i % 2 === 0 }), always({ IsExposing: false }));
  comparison.finish();
  assert.deepEqual(lines, [
    'camera summary: 100 compared; skipped: none; different: IsExposing 50x',
  ]);
});

test('a constant offset and a frozen value within the tolerance show in the summary', (t) => {
  const { lines, run, comparison } = compareTopic(t, { tolerance: { Temperature: 0.5 } });
  run(10, always({ Temperature: -10.3 }), always({ Temperature: -10 }));
  comparison.finish();
  run(10, always({ Temperature: 0 }), (i) => ({ Temperature: i % 2 ? -0.4 : 0.2 }));
  comparison.finish();
  // Without a number on both sides there is nothing to measure.
  run(1, always({ Temperature: 'NaN' }), always({ Temperature: 'NaN' }));
  run(1, always({ Temperature: 1 }), always({ Temperature: null }));
  comparison.finish();
  assert.deepEqual(lines, [
    'camera summary: 10 compared; skipped: none; different: none; ' +
      'v3 minus polling: Temperature mean -0.3 largest -0.3',
    'camera summary: 10 compared; skipped: none; different: none; ' +
      'v3 minus polling: Temperature mean +0.1 largest +0.4',
    'camera summary: 2 compared; skipped: none; different: Temperature 1x',
  ]);
});

test('a difference is not over because one side was missing', (t) => {
  const { lines, run, comparison } = compareTopic(t);
  run(2, always({ Gain: 1 }), always({ Gain: 2 }));
  comparison.skip('camera', 'polling failed');
  run(2, always({ Gain: 1 }), always({ Gain: 2 }));
  assert.equal(lines.length, 1);
  run(1, always({ Gain: 2 }), always({ Gain: 2 }));
  assert.equal(lines[1], 'camera.Gain: same again after 4 samples');
});

test('the rules reach into lists', (t) => {
  const { lines, run, comparison } = compareTopic(t, { tolerance: { 'Inputs.Value': 0.5 } });
  const inputs = (...values) => always({ Inputs: values.map((Value) => ({ Value })) });
  run(3, inputs(12, 5.4), inputs(12, 5));
  comparison.finish();
  assert.deepEqual(lines, [
    'camera summary: 3 compared; skipped: none; different: none; ' +
      'v3 minus polling: Inputs.1.Value mean +0.4 largest +0.4',
  ]);
});

// --- the devices -------------------------------------------------------------------------------------

const PINS_ONLY = ['focuser', 'guidecamera'];
const stateOf = (topic, state) =>
  fixture(
    `topics/${topic}.${state}${PINS_ONLY.includes(topic) ? '.pins' : topic === 'camera' ? '.nina' : ''}.json`
  );
const DEVICES = Object.keys(TOPICS);

test('every device of the app has a topic', () => {
  assert.deepEqual(DEVICES.toSorted(), DEVICE_SLOTS.map((slot) => slot.path).toSorted());
});

// Everything is connected; the ninaAPI answers with what `polled` holds.
function setupDevices(t, mode) {
  const env = setup(t, mode);
  const asked = [];
  const polled = {};
  for (const topic of DEVICES) {
    polled[topic] = { ...stateOf(topic, 'connected'), Name: `polled ${topic}` };
    t.mock.method(apiService, slotForPath(topic).apiAction, async (action) => {
      assert.equal(action, 'info');
      asked.push(topic);
      return { Success: true, Response: structuredClone(polled[topic]) };
    });
  }
  t.mock.method(apiService, 'focuserAfAction', async () => ({
    Success: true,
    autofocus_running: true,
  }));
  env.backend.history = history(...DEVICE_SLOTS.map((slot) => `${slot.event}-CONNECTED`));
  env.rig.topics = Object.fromEntries(DEVICES.map((topic) => [topic, stateOf(topic, 'connected')]));
  const shown = (topic) => store[slotForPath(topic).infoKey];
  return { ...env, asked, polled, shown };
}

test('v3 delivers all devices, the rest is polled as before', async (t) => {
  const env = setupDevices(t, 'v3');
  await start(env);
  env.asked.length = 0;
  await env.cycle(2);
  assert.deepEqual(env.asked, []);
  for (const topic of DEVICES) assert.deepEqual(env.shown(topic), stateOf(topic, 'connected'));
  assert.equal(apiService.focuserAfAction.mock.callCount(), 3, 'no topic has the autofocus run');
  assert.equal(store.focuserAfInfo.autofocus_running, true);
});

for (const [name, topicsOf] of [
  ['an older plugin that only knows the camera', () => ({ camera: V3 })],
  ['a plugin without a guide camera', (all) => ({ ...all, guidecamera: undefined })],
]) {
  test(`${name}: the polling delivers the others`, async (t) => {
    const env = setupDevices(t, 'v3');
    env.rig.topics = topicsOf(env.rig.topics);
    await start(env);
    env.asked.length = 0;
    await env.cycle();
    const missing = DEVICES.filter((topic) => !env.rig.topics[topic]);
    assert.ok(missing.length > 0);
    assert.deepEqual(env.asked.toSorted(), missing.toSorted());
    for (const topic of missing) assert.deepEqual(env.shown(topic), env.polled[topic]);
  });
}

test('one failing topic leaves the other devices alone', async (t) => {
  const env = setupDevices(t, 'v3');
  await start(env);
  env.rig.seq += 1;
  env.rig.topics.mount = fixture('topics/mount.error.json');
  env.rig.send({
    session: env.rig.session,
    seq: env.rig.seq,
    topic: 'mount',
    type: 'changed',
    data: env.rig.topics.mount,
  });
  env.asked.length = 0;
  await env.cycle();
  assert.deepEqual(env.asked, ['mount']);
  assert.deepEqual(env.shown('mount'), env.polled.mount);
});

test('the time of the mount page is there with v3 too', async (t) => {
  const env = setupDevices(t, 'v3');
  await start(env);
  // What TimeSyncSettings.vue reads
  const { UtcNow } = store.mountInfo.Coordinates.DateTime;
  assert.equal(new Date(UtcNow).toISOString(), '2026-12-25T21:30:15.500Z');
});

test('the same end of an exposure in another time zone is no new exposure', async (t) => {
  const { watch } = await import('vue');
  const env = setup(t, 'v3');
  env.rig.topics = {};
  await start(env);
  const cameraStore = useCameraStore();
  const ends = [];
  // What ExposureCountdown.vue does; it cannot be mounted here
  t.after(
    watch(
      () => cameraStore.exposureEndMs,
      (end) => ends.push(end),
      { flush: 'sync' }
    )
  );
  assert.equal(store.cameraInfo.ExposureEndTime, NINA_API.ExposureEndTime);
  env.rig.changeCamera(V3);
  assert.equal(store.cameraInfo.ExposureEndTime, V3.ExposureEndTime);
  assert.deepEqual(ends, []);
  env.rig.changeCamera({ ...V3, ExposureEndTime: '2026-12-25T21:31:00Z' });
  assert.deepEqual(ends, [Date.parse('2026-12-25T21:31:00Z')]);
});

// --- expected deviations of the devices --------------------------------------------------------------

const changesOf = (topic, ours, theirs) => [...differences(ours, theirs, TOPICS[topic]).keys()];

test('compare: the intended differences of all devices are not logged, everything else is', async (t) => {
  const env = setupDevices(t, 'compare');
  const { polled } = env;
  for (const topic of DEVICES) polled[topic] = stateOf(topic, 'connected');
  Object.assign(polled.camera, { HasBattery: false });
  Object.assign(polled.guidecamera, { HasBattery: false });
  // As the ninaAPI writes them, a second later
  const moment = { Now: '2026-12-25T22:30:16.5+01:00', UtcNow: '2026-12-25T21:30:16.5Z' };
  Object.assign(polled.mount, {
    TrackingRate: {},
    PrimaryAxisRates: [{}, {}],
    SecondaryAxisRates: [{}],
    UTCDate: '2026-12-25T21:30:16.5',
    Coordinates: { ...polled.mount.Coordinates, DateTime: moment },
    TargetCoordinates: { ...polled.mount.TargetCoordinates, DateTime: moment },
  });
  Object.assign(polled.dome, {
    Altitude: 'NaN',
    AltitudeDMS: '',
    ApplicationFollowing: false,
    FollowingType: 'Off',
  });
  await start(env);
  await env.cycle(20);
  assert.deepEqual(env.compared(), []);

  for (const topic of DEVICES) polled[topic].DriverVersion = '2.0';
  await env.cycle(2);
  assert.deepEqual(
    env.compared(),
    DEVICES.map((topic) => `[Rig compare] ${topic}.DriverVersion: v3 "1.0", polling "2.0"`)
  );

  env.logged.length = 0;
  store.clearAllStates();
  assert.equal(
    env.compared().filter((line) => line.includes('22 compared')).length,
    DEVICES.length
  );
});

test('compare: a device neither side has is not mentioned', async (t) => {
  const env = setup(t, 'compare');
  await start(env);
  await env.cycle();
  store.clearAllStates();
  assert.equal(env.compared().length, 1);
  assert.match(env.compared()[0], /camera summary/);
});

test('the mount moves with the sky, as number and as text', () => {
  const ours = { ...stateOf('mount', 'connected'), Slewing: false };
  const within = {
    RightAscension: 5.502,
    RightAscensionString: '05:30:09',
    DeclinationString: '-05° 15\' 30"',
    AzimuthString: '170° 10\' 00"',
    HoursToMeridianString: '00:15:09',
    Coordinates: { ...ours.Coordinates, RA: 5.498, DecString: '-05° 20\' 00"' },
  };
  assert.deepEqual(changesOf('mount', ours, { ...ours, ...within }), []);
  const beyond = {
    RightAscension: 5.504,
    RightAscensionString: '05:30:12',
    DeclinationString: '05° 15\' 00"',
    AzimuthString: '170° 08\' 00"',
    HoursToMeridianString: '-00:15:00',
    TimeToMeridianFlipString: 'unknown',
    Coordinates: { ...ours.Coordinates, RA: 5.496, DecString: '-05° 22\' 00"' },
  };
  assert.deepEqual(changesOf('mount', ours, { ...ours, ...beyond }).toSorted(), [
    'AzimuthString',
    'Coordinates.DecString',
    'Coordinates.RA',
    'DeclinationString',
    'HoursToMeridianString',
    'RightAscension',
    'RightAscensionString',
    'TimeToMeridianFlipString',
  ]);
  // During a slew only what does not move is compared.
  const slewing = { ...ours, ...beyond, Slewing: true, AtPark: !ours.AtPark };
  assert.deepEqual(changesOf('mount', ours, slewing).toSorted(), ['AtPark', 'Slewing']);
  assert.deepEqual(changesOf('mount', slewing, ours).toSorted(), ['AtPark', 'Slewing']);
});

test('the clock of the mount: ten seconds apart, or none on both sides', () => {
  const at = (UTCDate) => ({ UTCDate });
  assert.deepEqual(changesOf('mount', at('2026-12-25T21:30:10Z'), at('2026-12-25T21:30:20')), []);
  assert.equal(changesOf('mount', at('2026-12-25T21:30:10Z'), at('2026-12-25T21:30:21')).length, 1);
  assert.deepEqual(changesOf('mount', {}, at('0001-01-01T00:00:00')), []);
  assert.equal(changesOf('mount', {}, at('2026-12-25T21:30:21')).length, 1);
  assert.equal(changesOf('mount', at('2026-12-25T21:30:21Z'), at('0001-01-01T00:00:00')).length, 1);
});

test('guider: an old step is expected without guiding, fast steps are only counted', (t) => {
  const { LastGuideStep, ...guider } = stateOf('guider', 'connected');
  const theirs = { ...guider, LastGuideStep };
  assert.deepEqual(changesOf('guider', guider, theirs), ['LastGuideStep'], 'while guiding');
  const looping = { State: 'Looping' };
  const other = { ...theirs, ...looping, LastGuideStep: { ...LastGuideStep, RADuration: 1 } };
  assert.deepEqual(changesOf('guider', { ...theirs, ...looping }, other), [
    'LastGuideStep.RADuration',
  ]);
  assert.deepEqual(changesOf('guider', { ...guider, ...looping }, { ...theirs, ...looping }), []);

  const { lines, run, comparison } = compareTopic(t, TOPICS.guider);
  const pixelScale = (offset) => (i) => ({ PixelScale: i + offset, State: 'Guiding' });
  run(100, pixelScale(0), pixelScale(1));
  comparison.finish();
  assert.deepEqual(lines, [
    'camera summary: 100 compared; skipped: none; different: PixelScale 100x',
  ]);
});

test('guider: without a connection v3 leaves out what the ninaAPI may still have', () => {
  const { State, RMSError, LastGuideStep, ...rest } = stateOf('guider', 'connected');
  const theirs = { ...rest, State, RMSError, LastGuideStep };
  const lost = { ...rest, Connected: false };
  assert.deepEqual(changesOf('guider', lost, theirs), ['Connected']);
  assert.deepEqual(changesOf('guider', rest, { ...theirs, LastGuideStep: null }).toSorted(), [
    'RMSError',
    'State',
  ]);
});

test('right ascension, sidereal time and azimuth start again at 0', (t) => {
  const before = {
    RightAscension: 23.9995,
    RightAscensionString: '23:59:58',
    SiderealTime: 23.9995,
    SiderealTimeString: '23:59:58',
    Azimuth: 359.99,
    AzimuthString: '359° 59\' 30"',
    Coordinates: { RA: 23.9995, RAString: '23:59:58', RADegrees: 359.99 },
  };
  const after = {
    RightAscension: 0.0005,
    RightAscensionString: '00:00:02',
    SiderealTime: 0.0005,
    SiderealTimeString: '00:00:02',
    Azimuth: 0.01,
    AzimuthString: '00° 00\' 30"',
    Coordinates: { RA: 0.0005, RAString: '00:00:02', RADegrees: 0.01 },
  };
  assert.deepEqual(changesOf('mount', before, after), []);
  assert.deepEqual(changesOf('mount', after, before), []);
  assert.deepEqual(changesOf('mount', { Azimuth: 90 }, { Azimuth: 270 }), ['Azimuth']);
  // 24 means "does not track", 0 "flip now".
  const flip = 'TimeToMeridianFlip';
  assert.deepEqual(changesOf('mount', { [flip]: 24 }, { [flip]: 0 }), [flip]);

  const { lines, run, comparison } = compareTopic(t, TOPICS.mount);
  run(1, always({ Azimuth: 359.99 }), always({ Azimuth: 0.01 }));
  comparison.finish();
  assert.match(lines.at(-1), /v3 minus polling: Azimuth mean -0\.02 largest -0\.02$/);
});

test('the log says what is never compared, once per run', (t) => {
  const { lines, run, comparison } = compareTopic(t, TOPICS.dome);
  const named = () => lines.filter((line) => line.includes('never compared'));
  run(SUMMARY_MS / 1000, always({ Azimuth: 1 }), always({ Azimuth: 1 }));
  assert.deepEqual(named(), [
    'camera: never compared: Altitude, AltitudeDMS, ApplicationFollowing, FollowingType',
  ]);
  comparison.finish();
  run(1, always({}), always({}));
  assert.equal(named().length, 2);
});

test('a slew is visible in the summary and ends no difference of the position', (t) => {
  const { lines, run, comparison } = compareTopic(t, TOPICS.mount);
  const at = (Azimuth, Slewing, AtPark = false) => always({ Azimuth, Slewing, AtPark });
  run(2, at(10, false, true), at(20, false));
  run(100, at(10, true), at(20, true));
  assert.equal(lines.at(-1), 'camera.AtPark: same again after 2 samples', 'said during the slew');
  run(2, at(10, false), at(20, false));
  run(1, at(20, false), at(20, false));
  comparison.finish();
  assert.deepEqual(lines.slice(1), [
    'camera.Azimuth: v3 10, polling 20',
    'camera.AtPark: v3 true, polling false',
    'camera.AtPark: same again after 2 samples',
    'camera.Azimuth: same again after 4 samples',
    'camera summary: 105 compared; position not compared while slewing 100x; skipped: none; ' +
      'different: Azimuth 4x, AtPark 2x; v3 minus polling: Azimuth mean -8 largest -10',
  ]);
});

test('deviations that cancel each other out are listed', (t) => {
  const { lines, run, comparison } = compareTopic(t, { tolerance: { Value: 1 } });
  run(2, (i) => ({ Value: i ? 0.5 : -0.5 }), always({ Value: 0 }));
  comparison.finish();
  assert.match(lines[0], /v3 minus polling: Value mean 0 largest -0\.5$/);
});
