import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Capacitor } from '@capacitor/core';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
Capacitor.getPlatform = () => 'android';

// The plugin object is a proxy; without a phone it leads to this class.
const { SessionMonitorWeb } = await import('@/utils/sessionMonitorWeb');
const phone = SessionMonitorWeb.prototype;
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { default: hub } = await import('@/services/signalRNotificationService');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useToastStore } = await import('@/store/toastStore');
const { setAppBackgrounded } = await import('@/utils/appLifecycle');
const service = await import('@/services/sessionNotificationService');

const STREAM = (ip) => `ws://${ip}:8000/notifications/stream`;
let native;
let relay;
let settings;
let store;
let toasts;

function event(seq, severity, source = 'nina', message = `m${seq}`) {
  return { seq, severity, source, title: '', message };
}

// The phone side, with the rules of SessionMonitorPlugin.java
function fakeMonitor(t) {
  native = {
    enabled: false,
    connected: false,
    stoppedByUser: false,
    rigId: null,
    streamUrl: null,
    bootId: null,
    lastSeq: 0,
    coveredFrom: 0,
    missing: [],
    calls: [],
    acknowledged: [],
    toastsShownFor: undefined,
  };
  const status = () => ({ ...native });
  t.mock.method(phone, 'getStatus', async () => status());
  t.mock.method(phone, 'start', async (options) => {
    if (native.stoppedByUser) {
      throw Object.assign(new Error('stopped'), { code: 'STOPPED_BY_USER' });
    }
    native.calls.push(`start ${options.rigId}`);
    const { rigId, rigName, streamUrl, bootId, since } = options;
    Object.assign(native, { enabled: true, rigId, rigName, streamUrl, bootId });
    Object.assign(native, { lastSeq: since, coveredFrom: since, missing: [] });
    return status();
  });
  t.mock.method(phone, 'stop', async () => {
    native.calls.push('stop');
    native.enabled = false;
    return status();
  });
  t.mock.method(phone, 'allowStart', async () => {
    native.stoppedByUser = false;
    return status();
  });
  t.mock.method(phone, 'acknowledge', async (ack) => {
    native.acknowledged.push(ack);
  });
  t.mock.method(phone, 'setToastsShown', async ({ streamUrl }) => {
    native.toastsShownFor = streamUrl;
  });
}

beforeEach((t) => {
  freshPinia();
  localStorage.clear();
  setAppBackgrounded(false);
  settings = useSettingsStore();
  store = apiStore();
  store.isPINS = true;
  store.isBackendReachable = true;
  settings.connection.instances = [
    { id: 'A', name: 'Rig A', ip: '10.0.0.1', port: 5000 },
    { id: 'B', name: 'Rig B', ip: '10.0.0.2', port: 5000 },
  ];
  select('A');
  service.sessionNotificationState.relayAvailable = null;
  fakeMonitor(t);

  relay = { bootId: 'boot-a', events: [], lastSeq: 0, truncated: false, requests: [] };
  t.mock.method(apiPinsService, 'getPinsNotifications', async (since, limit) => {
    relay.requests.push({ since, limit });
    if (relay.error) throw relay.error;
    const { bootId, truncated } = relay;
    const lastSeq = relay.events.at(-1)?.seq ?? relay.lastSeq;
    const events = relay.events.filter((entry) => entry.seq > since).slice(-limit);
    return { bootId, lastSeq, truncated, events };
  });
  toasts = [];
  t.mock.method(useToastStore(), 'showToast', (toast) => toasts.push(toast));
});

function select(id) {
  const instance = settings.connection.instances.find((entry) => entry.id === id);
  settings.selectedInstanceId = id;
  settings.connection.ip = instance.ip;
}

function lastSeen(lastSeq, bootId = 'boot-a') {
  localStorage.setItem(
    'tns.sessionNotifications.cursor.v1',
    JSON.stringify({ host: settings.connection.ip, bootId, lastSeq, savedAt: Date.now() })
  );
}

function httpError(status) {
  return Object.assign(new Error(`HTTP ${status}`), { response: { status } });
}

test('an error before 200 later messages is still in the summary', async () => {
  lastSeen(1);
  relay.events = [
    event(2, 'error', 'nina', 'Park failed'),
    ...Array.from({ length: 200 }, (_, i) => event(i + 3, 'info')),
  ];
  await service.runCatchUp();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].type, 'error');
  assert.match(toasts[0].message, /Park failed/);
  assert.equal(service.loadCursor().lastSeq, 202);
});

test('the summary says when the rig no longer has the older events', async () => {
  lastSeen(1);
  relay.events = [event(600, 'info')];
  relay.truncated = true;
  await service.runCatchUp();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].type, 'warning');
  assert.match(toasts[0].message, /no longer stored/);
});

test('the cursor stays when the events could not be fetched', async () => {
  lastSeen(1);
  relay.events = [event(2, 'error')];
  relay.error = httpError(500);
  await service.runCatchUp();
  assert.equal(service.loadCursor().lastSeq, 1);
  assert.equal(service.sessionNotificationState.relayAvailable, null, 'an error is not a 404');

  relay.error = null;
  await service.runCatchUp();
  assert.equal(toasts.length, 1);
});

test('a restarted daemon counts from the start', async () => {
  lastSeen(50, 'before');
  relay.events = [event(1, 'warning'), event(2, 'warning')];
  await service.runCatchUp();
  assert.match(toasts[0].message, /m1/);
  assert.equal(service.loadCursor().lastSeq, 2);
});

test('the same rig at another address does not start over', async () => {
  lastSeen(2);
  relay.events = [event(1, 'error'), event(2, 'error')];
  settings.connection.ip = '192.168.1.9';
  await service.runCatchUp();
  assert.equal(toasts.length, 0);
});

test('what the monitor received but could not show is in the summary', async () => {
  lastSeen(0);
  relay.events = [event(1, 'error'), event(2, 'error', 'nina', 'blocked')];
  Object.assign(native, { enabled: true, bootId: 'boot-a', lastSeq: 2, missing: [[2, 2]] });
  await service.runCatchUp();
  assert.match(toasts[0].message, /blocked/);
  assert.doesNotMatch(toasts[0].message, /m1/);
  assert.deepEqual(native.acknowledged, [{ bootId: 'boot-a', seq: 2 }]);
});

test('a gap the monitor could not fill is reported once', async () => {
  lastSeen(10);
  relay.events = Array.from({ length: 500 }, (_, i) => event(i + 12, 'info'));
  relay.truncated = true;
  Object.assign(native, { enabled: true, connected: true, bootId: 'boot-a' });
  Object.assign(native, { coveredFrom: 10, lastSeq: 511, missing: [[11, 11]] });
  await service.runCatchUp();
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].message, /no longer stored/);
  assert.deepEqual(native.acknowledged, [{ bootId: 'boot-a', seq: 511 }]);

  relay.truncated = false;
  await service.checkInForeground();
  assert.equal(toasts.length, 1);
});

test('an event the monitor never got is shown when it had its time', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  lastSeen(10);
  relay.events = [event(11, 'error', 'system', 'Low voltage')];
  Object.assign(native, { enabled: true, connected: true, bootId: 'boot-a' });
  Object.assign(native, { coveredFrom: 10, lastSeq: 10 });
  await service.runCatchUp();
  now += 10_000;
  await service.checkInForeground();
  assert.equal(toasts.length, 0, 'the monitor is about to show it');

  now += 60_000;
  await service.checkInForeground();
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].message, /Low voltage/);
  assert.deepEqual(native.acknowledged.at(-1), { bootId: 'boot-a', seq: 11 });
});

test('an alert of the Raspberry Pi is shown while the app is open', async () => {
  lastSeen(0);
  await service.runCatchUp();
  relay.events = [event(1, 'warning', 'system', 'Low disk space')];
  await service.checkInForeground();
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].message, /Low disk space/);

  await service.checkInForeground();
  assert.equal(toasts.length, 1, 'once');
});

test('nothing is asked in the background', async () => {
  setAppBackgrounded(true);
  await service.checkInForeground();
  assert.equal(relay.requests.length, 0);
});

test('a Stop on the phone also switches the setting off and lasts', async () => {
  settings.setSessionNotifications({ background: true });
  await service.applyBackgroundMonitor();
  assert.deepEqual(native.calls, ['start A']);

  Object.assign(native, { enabled: false, stoppedByUser: true });
  await service.applyBackgroundMonitor();
  assert.equal(settings.sessionNotifications.background, false);
  assert.deepEqual(native.calls, ['start A']);

  await service.setBackgroundMonitor(true);
  assert.equal(settings.sessionNotifications.background, true);
  assert.deepEqual(native.calls, ['start A', 'start A']);
});

test('a Stop while the app is just starting the monitor wins', async (t) => {
  settings.setSessionNotifications({ background: true });
  const answer = apiPinsService.getPinsNotifications;
  t.mock.method(apiPinsService, 'getPinsNotifications', async (...args) => {
    native.stoppedByUser = true;
    return answer(...args);
  });
  await service.applyBackgroundMonitor();
  assert.deepEqual(native.calls, []);
  assert.equal(settings.sessionNotifications.background, false);
});

const UNWATCHABLE = {
  'an older daemon': () => (relay.error = httpError(404)),
  'standard N.I.N.A.': () => (store.isPINS = false),
};
for (const [name, prepare] of Object.entries(UNWATCHABLE)) {
  test(`choosing another rig stops the monitor, also with ${name} there`, async () => {
    settings.setSessionNotifications({ background: true });
    await service.applyBackgroundMonitor();
    assert.equal(native.enabled, true);
    select('B');
    prepare();
    await service.applyBackgroundMonitor();
    assert.equal(native.enabled, false);
    assert.equal(settings.sessionNotifications.background, true, 'back on for rig A');
  });
}

test('a lost connection does not stop the monitor', async () => {
  settings.setSessionNotifications({ background: true });
  await service.applyBackgroundMonitor();
  store.isPINS = false;
  store.isBackendReachable = false;
  await service.applyBackgroundMonitor();
  store.isPINS = true;
  relay.error = new Error('timeout');
  await service.applyBackgroundMonitor();
  // reached at another address, the relay does not answer yet
  settings.connection.instances[0].ip = '192.168.1.9';
  settings.connection.ip = '192.168.1.9';
  await service.applyBackgroundMonitor();
  assert.deepEqual(native.calls, ['start A']);
  assert.equal(native.enabled, true);
});

test('an edited address that leads to standard N.I.N.A. stops the monitor', async () => {
  settings.setSessionNotifications({ background: true });
  await service.applyBackgroundMonitor();
  settings.connection.instances[0].ip = '10.0.0.7';
  settings.connection.ip = '10.0.0.7';
  store.isPINS = false;
  store.pinsCheckResolvedOnce = false;
  await service.applyBackgroundMonitor();
  assert.equal(native.enabled, true, 'not recognised yet');
  store.pinsCheckResolvedOnce = true;
  await service.applyBackgroundMonitor();
  assert.equal(native.enabled, false);
});

test('the phone stays quiet only for the rig whose notifications the app receives', async (t) => {
  let connected = false;
  t.mock.method(hub, 'isSignalRConnected', () => connected);
  const update = async () => {
    service.updateToastsShown();
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
  await update();
  assert.equal(native.toastsShownFor, null);

  connected = true;
  await update();
  assert.equal(native.toastsShownFor, STREAM('10.0.0.1'));

  setAppBackgrounded(true);
  await update();
  assert.equal(native.toastsShownFor, null);
});
