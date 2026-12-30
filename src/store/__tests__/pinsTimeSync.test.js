import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { usePinsStore } = await import('@/store/pinsStore');

test('a new profile switches automatic time sync on', () => {
  freshPinia();
  const pins = usePinsStore();

  assert.equal(pins.enableTimeSyncForNewProfile(), true);
  assert.equal(pins.timeSyncEnabled, true);
});

test('a user who switched it off by hand keeps it off', () => {
  freshPinia();
  const pins = usePinsStore();
  pins.setTimeSync(false);

  assert.equal(pins.enableTimeSyncForNewProfile(), false);
  assert.equal(pins.timeSyncEnabled, false);
});

test('nothing to do when sync is already on', () => {
  freshPinia();
  const pins = usePinsStore();
  pins.setTimeSync(true);

  assert.equal(pins.enableTimeSyncForNewProfile(), false);
  assert.equal(pins.timeSyncEnabled, true);
});

// --- store.syncSystemTime: when the app sets the Pi's clock -------------------

const { apiStore, TIME_SYNC_RETRY_INTERVAL_MS } = await import('@/store/store');
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { default: axios } = await import('axios');

// A Pi that booted with a stale clock (no RTC): 45 days behind the phone.
const staleClock = () => ({ timestamp: Date.now() / 1000 - 45 * 86400 });

function setupSync(t, { setResult = true, deviceTime = staleClock } = {}) {
  freshPinia();
  usePinsStore().setTimeSync(true);
  const store = apiStore();
  const calls = { fetch: 0, set: 0 };
  t.mock.method(apiPinsService, 'fetchSystemTime', async () => {
    calls.fetch++;
    return deviceTime();
  });
  t.mock.method(apiPinsService, 'setSystemTime', async () => {
    calls.set++;
    return typeof setResult === 'function' ? setResult() : setResult;
  });
  return { store, calls };
}

test('a stale Pi clock is set once and then left alone', async (t) => {
  const { store, calls } = setupSync(t);

  await store.syncSystemTime();
  await store.syncSystemTime();

  assert.equal(calls.set, 1);
  assert.equal(calls.fetch, 1);
  assert.equal(store.isTimeSynced, true);
});

test('a failed set is retried after the retry interval, not given up', async (t) => {
  let ok = false;
  const { store, calls } = setupSync(t, { setResult: () => ok });

  await store.syncSystemTime();
  assert.equal(store.isTimeSynced, false);
  assert.ok(store.timeSyncRetryAt >= Date.now() + TIME_SYNC_RETRY_INTERVAL_MS - 1000);

  // Within the retry interval the next poll cycle does not hammer the daemon
  await store.syncSystemTime();
  assert.equal(calls.set, 1);

  ok = true;
  store.timeSyncRetryAt = Date.now() - 1; // retry interval over
  await store.syncSystemTime();
  assert.equal(calls.set, 2);
  assert.equal(store.isTimeSynced, true);
});

test('an unreachable time endpoint is retried too', async (t) => {
  const { store, calls } = setupSync(t, { deviceTime: () => null });

  await store.syncSystemTime();

  assert.equal(calls.set, 0);
  assert.equal(store.isTimeSynced, false);
  assert.ok(store.timeSyncRetryAt > Date.now());
});

test('returning from the background checks the time again (Pi rebooted meanwhile)', async (t) => {
  const { store, calls } = setupSync(t);
  await store.syncSystemTime();
  assert.equal(calls.set, 1);

  store.setPageReturnedFromBackground();
  await store.syncSystemTime();

  assert.equal(calls.fetch, 2);
  assert.equal(calls.set, 2);
});

test('overlapping poll cycles send a single set request', async (t) => {
  const { store, calls } = setupSync(t);

  await Promise.all([store.syncSystemTime(), store.syncSystemTime(), store.syncSystemTime()]);

  assert.equal(calls.set, 1);
});

test('an attempt cut off by a resume does not delay the fresh check', async (t) => {
  let release;
  const { store, calls } = setupSync(t, {
    // The request in flight is aborted on resume and reports a failure
    setResult: () => new Promise((resolve) => (release = resolve)),
  });

  const stale = store.syncSystemTime();
  await new Promise((resolve) => setImmediate(resolve));
  store.setPageReturnedFromBackground();
  release(false);
  await stale;

  assert.equal(store.timeSyncRetryAt, 0);
  assert.equal(store.isTimeSynced, false);
  assert.equal(calls.set, 1);
});

test('nothing is sent when automatic sync is off', async (t) => {
  const { store, calls } = setupSync(t);
  usePinsStore().setTimeSync(false);

  await store.syncSystemTime();

  assert.equal(calls.fetch, 0);
});

// --- apiPinsService: the global interceptor resolves failures instead of throwing ---

test('setSystemTime reports the interceptor error envelope as a failure', async (t) => {
  t.mock.method(axios, 'post', async () => ({
    status: 500,
    data: { Success: false, StatusCode: 500, Error: 'timedatectl failed', Type: 'API' },
  }));

  assert.equal(await apiPinsService.setSystemTime(Math.floor(Date.now() / 1000)), false);
});

test('setSystemTime reports a 2xx answer as success', async (t) => {
  t.mock.method(axios, 'post', async () => ({ status: 200, data: { success: true } }));

  assert.equal(await apiPinsService.setSystemTime(Math.floor(Date.now() / 1000)), true);
});

test('fetchSystemTime hands back no time for an error envelope', async (t) => {
  t.mock.method(axios, 'get', async () => ({
    status: 401,
    data: { Success: false, StatusCode: 401, Error: 'Unauthorized', Type: 'API' },
  }));

  assert.equal(await apiPinsService.fetchSystemTime(), null);
});
