import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { apiFailure, apiNetworkFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { disconnectedByEndOfNight, useDeviceProblemStore } =
  await import('@/store/deviceProblemStore');
const { useSecureObservatoryStore } = await import('@/store/secureObservatoryStore');
const { default: apiService } = await import('@/services/apiService');
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { noteEquipmentRequest } = await import('@/services/api/disconnectIntents');
const { connectDevice, connectProfileDevice, cancelDeviceConnect } =
  await import('@/utils/deviceConnection');

const settle = () => new Promise((resolve) => setImmediate(resolve));
const DISCONNECT_MOUNT = 'http://rig:1888/v2/api/equipment/mount/disconnect';

// A profile of its own per test: which devices worked before is kept in localStorage.
let profileCounter = 0;
const profileOf = () => ({
  Id: `profile-${++profileCounter}`,
  CameraSettings: { Id: 'cam-1', IndiDriver: 'indi_asi_ccd' },
  TelescopeSettings: { Id: 'mount-1', IndiDriver: 'indi_eqmod_telescope' },
});

const history = (...events) => ({
  Success: true,
  Response: events.map(([Event, minute]) => ({
    Event,
    Time: new Date(Date.UTC(2026, 11, 1, 20, minute)).toISOString(),
  })),
});
const MOUNT_UP = history(['MOUNT-CONNECTED', 1]);
const MOUNT_GONE = history(['MOUNT-CONNECTED', 1], ['MOUNT-DISCONNECTED', 2]);

async function setup(t, stubs = {}) {
  freshPinia();
  const backend = { profile: profileOf() };
  const methods = {
    profileAction: async () => ({ Success: true, Response: backend.profile }),
    mountAction: async () => ({ Success: true, Response: [] }),
    cameraAction: async () => ({ Success: true, Response: [] }),
    ...stubs,
  };
  for (const [name, method] of Object.entries(methods)) t.mock.method(apiService, name, method);
  t.mock.method(apiPinsService, 'getINDIProperties', async () => ({ Success: true, Response: [] }));
  const store = apiStore();
  store.clearAllStates();
  useSecureObservatoryStore().supported = false;
  await store.fetchProfilInfos();
  store.isBackendReachable = true;
  return { store, problems: useDeviceProblemStore(), backend };
}

const mountEntry = { Id: 'mount-1', DisplayName: 'EQMod (INDI)', Category: 'INDI' };
const options = { t: (key) => key, refreshDevices: async () => [], confirmMount: async () => true };
const refuse = async (action) =>
  action.startsWith('connect')
    ? apiFailure(400, { Error: 'Failed to connect' })
    : { Success: true, Response: [mountEntry] };

// --- Connect attempts -----------------------------------------------------------------------------

test('a refused connect is recorded the same way from the dropdown and from connect all', async (t) => {
  const { problems } = await setup(t, { mountAction: refuse });

  await assert.rejects(connectDevice('mountAction', mountEntry, options), /Failed to connect/);
  await settle();
  const single = { ...problems.problemOf('mountAction'), at: 0 };
  problems.clear('mountAction');

  await assert.rejects(connectProfileDevice('mountAction'), /Failed to connect/);
  await settle();
  assert.deepEqual({ ...problems.problemOf('mountAction'), at: 0 }, single);
  assert.equal(single.kind, 'failed');
  assert.equal(single.detail, 'Failed to connect');
  assert.equal(single.device.category, 'INDI');
});

test('the next successful connect clears the problem, a running retry keeps it', async (t) => {
  let answer = apiFailure(400, { Error: 'no' });
  const { problems } = await setup(t, {
    mountAction: async (action) => (action === 'connect' ? answer : { Success: true }),
  });
  await assert.rejects(connectProfileDevice('mountAction'));
  answer = new Promise((resolve) => setTimeout(() => resolve({ Success: true }), 5));
  const retry = connectProfileDevice('mountAction');
  assert.ok(problems.problemOf('mountAction'));
  assert.ok(problems.isAttemptRunning('mountAction'));
  await retry;
  assert.equal(problems.problemOf('mountAction'), null);
  assert.equal(problems.isAttemptRunning('mountAction'), false);
});

test('an OFFLINE device that does not come back counts as not found', async (t) => {
  const { problems } = await setup(t);
  const offline = { Id: 'mount-1', DisplayName: 'EQMod (OFFLINE)', Category: 'OFFLINE' };
  const result = await connectDevice('mountAction', offline, options);
  assert.equal(result.status, 'notFound');
  assert.equal(problems.problemOf('mountAction').kind, 'notFound');
});

test('connect all learns from the device list that the device is OFFLINE', async (t) => {
  const entry = { Id: 'mount-1', DisplayName: 'EQMod (INDI) (OFFLINE)', Category: 'OFFLINE' };
  const { problems } = await setup(t, {
    mountAction: async (action) =>
      action === 'connect' ? apiFailure(400, {}) : { Success: true, Response: [entry] },
  });
  await assert.rejects(connectProfileDevice('mountAction'));
  await settle();
  assert.equal(problems.problemOf('mountAction').kind, 'notFound');
});

test('a declined, cancelled or aborted connect is no error', async (t) => {
  let finish;
  const { problems } = await setup(t, {
    mountAction: () => new Promise((resolve) => (finish = resolve)),
    mountCancelConnect: async () => ({ Success: true }),
  });
  const declined = await connectDevice('mountAction', mountEntry, {
    ...options,
    confirmMount: async () => false,
  });
  assert.equal(declined.status, 'cancelled');

  const running = connectDevice('mountAction', mountEntry, options);
  await settle();
  await cancelDeviceConnect('mountAction');
  finish(apiFailure(400, { Error: 'cancelled' }));
  assert.equal((await running).status, 'cancelled');

  const aborted = connectDevice('mountAction', mountEntry, options);
  await settle();
  finish({ Success: false, StatusCode: 499, Error: 'Request canceled' });
  assert.equal((await aborted).status, 'cancelled');
  assert.equal(problems.problemOf('mountAction'), null);
});

test('no answer is told apart from a refusal and says nothing once the backend is gone', async (t) => {
  const { store, problems } = await setup(t, {
    mountAction: async () => apiNetworkFailure('timeout of 60000ms exceeded'),
  });
  await assert.rejects(connectProfileDevice('mountAction'));
  assert.equal(problems.problemOf('mountAction').kind, 'noAnswer');

  store.clearAllStates();
  assert.equal(problems.problemOf('mountAction'), null);
  assert.equal((await connectProfileDevice('mountAction')).status, 'cancelled');
  assert.equal(problems.problemOf('mountAction'), null);
});

// --- Drop-outs ------------------------------------------------------------------------------------

test('a connected device that drops out is a lost connection', async (t) => {
  const { store, problems } = await setup(t);
  store.processEventHistory(MOUNT_UP);
  store.processEventHistory(MOUNT_GONE);
  await settle();
  const { kind, workedBefore } = problems.problemOf('mountAction');
  assert.deepEqual([kind, workedBefore], ['lost', true]);
});

test('a device the app disconnected on purpose is no error, the next drop-out is', async (t) => {
  const { store, problems } = await setup(t);
  store.processEventHistory(MOUNT_UP);
  noteEquipmentRequest(DISCONNECT_MOUNT, Promise.resolve());
  store.processEventHistory(MOUNT_GONE);
  await settle();
  assert.equal(problems.problemOf('mountAction'), null);

  store.processEventHistory(history(['MOUNT-DISCONNECTED', 2], ['MOUNT-CONNECTED', 3]));
  store.processEventHistory(history(['MOUNT-CONNECTED', 3], ['MOUNT-DISCONNECTED', 4]));
  await settle();
  assert.equal(problems.problemOf('mountAction').kind, 'lost');
});

test('a device that was disconnected before the app looked is not lost', async (t) => {
  const { store, problems } = await setup(t);
  store.processEventHistory(MOUNT_GONE);
  await settle();
  assert.equal(problems.problemOf('mountAction'), null);
});

test('an interrupted or restarted backend is not a drop-out of the devices', async (t) => {
  const { store, problems } = await setup(t);
  store.processEventHistory(MOUNT_UP);
  store.clearAllStates();
  store.processEventHistory(MOUNT_GONE);
  await settle();
  assert.equal(problems.problemOf('mountAction'), null, 'after a lost connection');

  store.processEventHistory(MOUNT_UP);
  store.processEventHistory(history());
  await settle();
  assert.equal(problems.problemOf('mountAction'), null, 'after a restart');
});

test('a backend shutting down takes its devices along without an error', async (t) => {
  const { store, problems } = await setup(t);
  store.processEventHistory(MOUNT_UP);
  store.processEventHistory(MOUNT_GONE);
  await settle();
  assert.ok(problems.problemOf('mountAction'));
  store.clearAllStates();
  assert.equal(problems.problemOf('mountAction'), null);
});

test('the end-of-night run disconnects on purpose', async (t) => {
  const { store, problems } = await setup(t);
  useSecureObservatoryStore().supported = true;
  const status = {
    state: 'done',
    startedAt: new Date(Date.UTC(2026, 11, 1, 20, 1, 30)).toISOString(),
    steps: [{ id: 'disconnect', state: 'done' }],
  };
  t.mock.method(apiService, 'secureObservatoryStatus', async () => ({ supported: true, status }));
  store.processEventHistory(MOUNT_UP);
  store.processEventHistory(MOUNT_GONE);
  await settle();
  await settle();
  assert.equal(problems.problemOf('mountAction'), null);
});

test('a run of the night before does not explain a drop-out of today', () => {
  const at = (day, hour) => new Date(Date.UTC(2026, 11, day, hour)).toISOString();
  const status = {
    state: 'done',
    startedAt: at(2, 4),
    steps: [{ id: 'disconnect', state: 'done' }],
  };
  assert.equal(disconnectedByEndOfNight(status, { connectedAt: at(1, 20), at: at(2, 5) }), true);
  assert.equal(disconnectedByEndOfNight(status, { connectedAt: at(2, 20), at: at(2, 22) }), false);
  assert.equal(disconnectedByEndOfNight(null, { connectedAt: at(1, 20), at: at(2, 5) }), false);
});

test('a device connected again has no problem and is remembered as working', async (t) => {
  const { store, problems } = await setup(t, { mountAction: refuse });
  await assert.rejects(connectProfileDevice('mountAction'));
  assert.equal(problems.problemOf('mountAction').workedBefore, false);

  store.processEventHistory(MOUNT_UP);
  store.mountInfo = { Connected: true, DeviceId: 'mount-1' };
  store.noteConnectedDevices();
  assert.equal(problems.problemOf('mountAction'), null);

  await assert.rejects(connectProfileDevice('mountAction'));
  assert.equal(problems.problemOf('mountAction').workedBefore, true);
});

// --- Resets and profile state -----------------------------------------------------------------------

test('another profile, device or driver voids the error; an unrelated change does not', async (t) => {
  const { store, problems, backend } = await setup(t, { mountAction: refuse });
  const fail = () => assert.rejects(connectProfileDevice('mountAction'));
  const change = async (patch) => {
    backend.profile = { ...backend.profile, ...patch };
    await store.fetchProfilInfos();
  };

  await fail();
  await change({ ImageFileSettings: { FilePath: 'D:/new' } });
  assert.ok(problems.problemOf('mountAction'));

  await change({ TelescopeSettings: { Id: 'mount-1', IndiDriver: 'indi_lx200am5' } });
  assert.equal(problems.problemOf('mountAction'), null, 'driver');

  await fail();
  await change({ TelescopeSettings: { Id: 'mount-2', IndiDriver: 'indi_lx200am5' } });
  assert.equal(problems.problemOf('mountAction'), null, 'device');

  await fail();
  await change({ Id: 'another-profile' });
  assert.equal(problems.problemOf('mountAction'), null, 'profile');
});

test('an attempt of the previous profile cannot report into the new one', async (t) => {
  let finish;
  const { store, problems, backend } = await setup(t, {
    mountAction: () => new Promise((resolve) => (finish = resolve)),
  });
  const running = connectProfileDevice('mountAction');
  await settle();
  backend.profile = profileOf();
  await store.fetchProfilInfos();
  finish(apiFailure(400, { Error: 'old' }));
  await assert.rejects(running);
  assert.equal(problems.problemOf('mountAction'), null);
});

test('switching the instance forgets every problem', async (t) => {
  const { store, problems } = await setup(t, { mountAction: refuse });
  await assert.rejects(connectProfileDevice('mountAction'));
  await store.switchBackend();
  assert.deepEqual(problems.problems, {});
  assert.equal(store.profileStatus, 'loading');
});

test('the profile state tells loading, failed, loaded and a later hiccup apart', async (t) => {
  freshPinia();
  const store = apiStore();
  store.clearAllStates();
  assert.equal(store.profileStatus, 'loading');

  let answer = { Success: false, StatusCode: 499, Error: 'Request canceled' };
  t.mock.method(apiService, 'profileAction', async () => answer);
  await store.fetchProfilInfos();
  assert.equal(store.profileStatus, 'loading', 'an aborted request says nothing');

  answer = apiFailure(500, { Error: 'not ready' });
  await store.fetchProfilInfos();
  assert.equal(store.profileStatus, 'error');

  answer = { Success: true, Response: { Id: 'empty', CameraSettings: { Id: 'No_Device' } } };
  await store.reloadProfile();
  assert.equal(store.profileStatus, 'ready');
  assert.deepEqual(store.existingEquipmentList, []);

  answer = apiNetworkFailure();
  await store.fetchProfilInfos();
  assert.equal(store.profileStatus, 'ready', 'the loaded profile stays in use');
});
