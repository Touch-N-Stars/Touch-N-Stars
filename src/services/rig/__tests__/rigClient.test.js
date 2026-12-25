import test from 'node:test';
import assert from 'node:assert/strict';
import {
  installBrowserGlobals,
  freshPinia,
  FakeWebSocket,
} from '../../../test-helpers/browserEnv.js';
import { createFakeRig, fixture, settle } from '../../../test-helpers/fakeRig.js';

installBrowserGlobals();

const { watch } = await import('vue');
const { rawHttp } = await import('@/services/api/core');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { setAppBackgrounded } = await import('@/utils/appLifecycle');
const {
  default: rigClient,
  SILENCE_MS,
  STATE_POLL_MS,
  START_OVER_MS,
} = await import('../rigClient.js');
const { default: liveState } = await import('../liveState.js');

// One Pinia for the file: core.js keeps the first one it sees.
freshPinia();
const store = apiStore();
const settingsStore = useSettingsStore();

const CONNECTED = fixture('topics/camera.connected.nina.json');
const withTemperature = (Temperature) => ({ ...CONNECTED, Temperature });

function setup(t, mode = 'v3') {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  for (const method of ['log', 'warn', 'error']) t.mock.method(console, method, () => {});
  store.clearAllStates();
  settingsStore.connection.ip = '10.0.0.5';
  settingsStore.connection.port = 5000;
  settingsStore.rigConnectionMode = mode;
  store.isCameraConnected = true;
  t.after(() => {
    rigClient.disconnect();
    setAppBackgrounded(false);
  });
  const rig = createFakeRig(t, rawHttp);
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await settle();
  };
  return { rig, tick };
}

async function goLive(rig) {
  rigClient.connect();
  await settle();
  await rig.accept();
}

// Every temperature the store shows from here on
function watchTemperatures(t) {
  const shown = [];
  t.after(
    watch(
      () => store.cameraInfo.Temperature,
      (value) => shown.push(value),
      { flush: 'sync' }
    )
  );
  return shown;
}

const temperature = () => store.cameraInfo.Temperature;
const delivers = () => liveState.owns('cameraInfo');

test('connects like the contract says: info, socket, first message, state', async (t) => {
  const { rig } = setup(t);
  rigClient.connect();
  await settle();
  assert.deepEqual(rig.requests, ['http://10.0.0.5:5000/api/v3/info']);
  assert.equal(rig.socket.url, 'ws://10.0.0.5:5000/ws/events');

  rig.socket.emitOpen();
  await settle();
  assert.equal(rig.count('/state'), 0, 'not before the first message');

  rig.heartbeat();
  await settle();
  assert.equal(rig.requests.at(-1), 'http://10.0.0.5:5000/api/v3/state');
  assert.deepEqual(store.cameraInfo, CONNECTED);
  assert.equal(delivers(), true);

  rig.changeCamera(withTemperature(-10));
  assert.equal(temperature(), -10);
});

test('events that arrive while the state is read are applied after it', async (t) => {
  const { rig } = setup(t);
  rigClient.connect();
  await settle();
  rig.socket.emitOpen();
  rig.hold = 'answer';
  rig.changeCamera(withTemperature(1));
  await settle();
  rig.changeCamera(withTemperature(2));
  rig.changeCamera(withTemperature(3));
  assert.equal(temperature(), undefined, 'nothing is shown before the state');

  await rig.release();
  assert.equal(temperature(), 3);
  assert.equal(rig.sockets.length, 1, 'no gap was seen');
});

test('events the state contains already are dropped', async (t) => {
  const { rig } = setup(t);
  const shown = watchTemperatures(t);
  rigClient.connect();
  await settle();
  rig.socket.emitOpen();
  rig.hold = 'request';
  for (const value of [1, 2, 3]) rig.changeCamera(withTemperature(value));
  await settle();
  await rig.release();
  rig.changeCamera(withTemperature(4));
  assert.deepEqual(shown, [3, 4], 'no step back to an older value');
  assert.equal(rig.sockets.length, 1);
});

test('a socket that opens but stays silent is dead too', async (t) => {
  const { rig, tick } = setup(t);
  rigClient.connect();
  await settle();
  rig.socket.emitOpen();
  await tick(SILENCE_MS);
  assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED);
  assert.equal(delivers(), true, 'the state is read');
});

test('a socket lost while the state is read does not go live with it', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.stateFails = 0;
  rig.socket.emitClose();
  await tick(1000);
  rig.stateFails = null;
  rig.hold = 'answer';
  await rig.accept();
  rig.socket.emitClose();
  await rig.release(1);
  assert.equal(delivers(), false);

  rig.hold = null;
  await tick(START_OVER_MS * 2);
  await rig.accept();
  rig.changeCamera(withTemperature(1));
  assert.equal(temperature(), 1);
});

test('a topic the new state does not contain is no longer delivered', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  await settle();
  assert.equal(delivers(), true);
  rig.topics = {};
  await tick(STATE_POLL_MS);
  assert.equal(delivers(), false);
});

test('the state can no longer be read during an outage: the polling has to deliver', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  await settle();
  assert.equal(delivers(), true);
  rig.stateFails = 500;
  await tick(STATE_POLL_MS);
  assert.equal(delivers(), false);
});

test('a gap in seq starts over and ends with the current value', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.changeCamera(withTemperature(1), { lost: true });
  const states = rig.count('/state');
  rig.changeCamera(withTemperature(2));
  await settle();
  assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED);
  assert.equal(rig.count('/state'), states + 1, 'the state is read while the socket is down');
  assert.equal(temperature(), 2);

  await tick(START_OVER_MS);
  assert.equal(rig.sockets.length, 2);
  await rig.accept();
  rig.changeCamera(withTemperature(3));
  assert.equal(temperature(), 3);
  const quiet = rig.count('/state');
  await tick(STATE_POLL_MS * 2);
  assert.equal(rig.count('/state'), quiet, 'no reading once the events flow again');
});

test('a heartbeat with a higher seq is a gap too', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.changeCamera(withTemperature(1), { lost: true });
  rig.heartbeat();
  await settle();
  assert.equal(temperature(), 1);
  await tick(START_OVER_MS);
  assert.equal(rig.sockets.length, 2);
});

test('a one-time event keeps its number, unknown topics do no harm', async (t) => {
  const { rig } = setup(t);
  await goLive(rig);
  rig.seq += 1;
  rig.send({ session: rig.session, seq: rig.seq, topic: 'images', type: 'saved', data: {} });
  rig.seq += 1;
  rig.send({ session: rig.session, seq: rig.seq, topic: 'unknown', type: 'changed', data: {} });
  rig.changeCamera(withTemperature(1));
  assert.equal(temperature(), 1);
  assert.equal(rig.sockets.length, 1);
});

test('a new session (plugin restarted) is taken over completely', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.session = 'another-session';
  rig.seq = 0;
  rig.topics = { camera: withTemperature(20) };
  rig.heartbeat();
  await settle();
  assert.equal(temperature(), 20);
  await tick(START_OVER_MS);
  await rig.accept();
  rig.changeCamera(withTemperature(19));
  assert.equal(temperature(), 19);
  assert.equal(rig.sockets.length, 2);
});

test('12 s without a message: the state is read every 2 s until the socket is back', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  await tick(SILENCE_MS - 1);
  rig.heartbeat();
  await tick(SILENCE_MS - 1);
  assert.equal(rig.socket.readyState, FakeWebSocket.OPEN, 'a heartbeat keeps it alive');

  rig.changeCamera(withTemperature(1), { lost: true });
  const states = rig.count('/state');
  await tick(1);
  assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED);
  assert.equal(rig.count('/state'), states + 1);
  assert.equal(temperature(), 1);

  rig.changeCamera(withTemperature(2), { lost: true });
  await tick(STATE_POLL_MS);
  assert.equal(rig.count('/state'), states + 2);
  assert.equal(temperature(), 2);
  assert.equal(delivers(), true);

  await rig.accept();
  rig.changeCamera(withTemperature(3));
  assert.equal(temperature(), 3);
});

test('a socket that closes is dialed again with a growing delay', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  let dials = 0;
  for (let second = 0; second < 40; second++) {
    await tick(1000);
    if (rig.socket.readyState === FakeWebSocket.CONNECTING) {
      dials += 1;
      rig.socket.emitClose();
      assert.equal(delivers(), true, 'a failed dial changes nothing while the state is read');
      await settle();
    }
  }
  assert.ok(dials >= 5 && dials <= 12, `${dials} dials in 40 s`);
});

test('v3 disappears: nothing is delivered any more; it comes back by itself', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.hold = 'answer';
  rig.stateFails = 0;
  rig.socket.emitClose();
  assert.equal(delivers(), false, 'the polling does not wait for the state');
  rig.hold = null;
  await rig.release();
  assert.equal(delivers(), false);
  assert.equal(store.cameraInfo.Connected, true, 'the last value stays until the polling writes');

  await tick(1000);
  rig.socket.emitClose();
  rig.stateFails = null;
  await tick(STATE_POLL_MS);
  assert.equal(delivers(), true);
});

test('a state that cannot be read while connecting starts over, not in a tight loop', async (t) => {
  const { rig, tick } = setup(t);
  rig.stateFails = 500;
  rigClient.connect();
  await settle();
  await rig.accept();
  for (let second = 0; second < 30; second++) {
    await tick(1000);
    if (rig.socket.readyState === FakeWebSocket.CONNECTING) await rig.accept();
  }
  assert.ok(rig.sockets.length <= 7, `${rig.sockets.length} sockets in 30 s`);
  assert.equal(delivers(), false);
});

test('rig switch during a pending state request: the late answer has no effect', async (t) => {
  const { rig, tick } = setup(t);
  rig.hold = 'answer';
  rigClient.connect();
  await settle();
  await rig.accept();
  assert.equal(rig.held.length, 1);
  const oldSocket = rig.socket;

  settingsStore.connection.ip = '10.0.0.9';
  await store.switchBackend();
  assert.equal(oldSocket.readyState, FakeWebSocket.CLOSED);

  // The new rig is there before the old one answers.
  rig.hold = null;
  rig.session = 'other-rig';
  rig.topics = { camera: withTemperature(20) };
  store.isCameraConnected = true;
  await goLive(rig);
  assert.equal(rig.requests.at(-1), 'http://10.0.0.9:5000/api/v3/state');
  assert.equal(temperature(), 20);

  await rig.release();
  assert.equal(temperature(), 20, 'answer of the old rig');
  oldSocket.emitMessage(
    JSON.stringify({ ...fixture('events/camera.changed.nina.json'), session: 'other-rig', seq: 2 })
  );
  assert.equal(temperature(), 20, 'event of the old rig');
  await tick(STATE_POLL_MS);
  assert.equal(rig.sockets.length, 2);
});

test('a late answer to /info of the old rig opens nothing', async (t) => {
  const { rig } = setup(t);
  let answer;
  rawHttp.get.mock.mockImplementationOnce(
    () => new Promise((resolve) => (answer = () => resolve({ status: 200, data: rig.info })))
  );
  rigClient.connect();
  await store.switchBackend();
  answer();
  await settle();
  assert.equal(rig.sockets.length, 0);
});

test('a state read during an outage does not win over the events that follow it', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.hold = 'answer';
  rig.socket.emitClose();
  await settle();
  assert.equal(rig.held.length, 1, 'read because the socket is down');
  rig.hold = null;
  await tick(1000);
  await rig.accept();
  rig.changeCamera(withTemperature(5));
  await rig.release();
  assert.equal(temperature(), 5);
});

test('neither does one requested while the socket was coming back, answered or failed', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  for (const fails of [null, 0]) {
    rig.socket.emitClose();
    await tick(1000);
    rig.hold = 'answer';
    await rig.accept();
    rig.stateFails = fails;
    await tick(STATE_POLL_MS);
    assert.equal(rig.held.length, 2, 'one to go live, one of the outage');
    rig.stateFails = null;
    rig.hold = null;
    await rig.release(1);
    rig.changeCamera(withTemperature(6));
    await rig.release();
    assert.equal(temperature(), 6);
    assert.equal(delivers(), true);
    rig.changeCamera(withTemperature(7));
    assert.equal(temperature(), 7);
  }
});

test('background closes everything, resume starts over', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  // What pauseApp() in App.vue does
  setAppBackgrounded(true);
  store.stopFetchingInfo();
  assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED);
  const requests = rig.requests.length;
  // A poll cycle that was under way
  rigClient.connect();
  await tick(60000);
  assert.equal(rig.requests.length, requests, 'no request in the background');
  assert.equal(rig.sockets.length, 1);

  rig.changeCamera(withTemperature(7), { lost: true });
  setAppBackgrounded(false);
  await goLive(rig);
  assert.equal(temperature(), 7);
  assert.equal(rig.sockets.length, 2);
});

test('a plugin without v3 is asked once per connection', async (t) => {
  const { rig, tick } = setup(t);
  rig.infoFails = 404;
  for (let i = 0; i < 3; i++) {
    rigClient.connect();
    await tick(2000);
  }
  assert.equal(rig.requests.length, 1);
  assert.equal(rig.sockets.length, 0);

  // Updated: NINA restarts, the backend is lost and found again.
  rig.infoFails = null;
  store.clearAllStates();
  store.isCameraConnected = true;
  await goLive(rig);
  assert.equal(delivers(), true);
});

test('the start page of the app or an unknown contract is no v3', async (t) => {
  const { rig } = setup(t);
  for (const info of ['<!DOCTYPE html>', { ...rig.info, contractVersion: 99 }]) {
    rig.info = info;
    rigClient.connect();
    await settle();
    rigClient.disconnect();
  }
  assert.equal(rig.requests.length, 2);
  assert.equal(rig.sockets.length, 0);
});

test('no answer to /info says nothing: it is asked again, with a growing pause', async (t) => {
  const { rig, tick } = setup(t);
  for (const [status, pause] of [
    [0, START_OVER_MS],
    [503, START_OVER_MS * 2],
  ]) {
    rig.infoFails = status;
    const asked = rig.count('/info');
    rigClient.connect();
    await settle();
    await tick(pause - 1);
    rigClient.connect();
    await settle();
    assert.equal(rig.count('/info'), asked + 1);
    await tick(1);
  }
  rig.infoFails = null;
  await goLive(rig);
  assert.equal(rig.count('/info'), 3);
  assert.equal(delivers(), true);
});

test('another rig or a resume does not wait for the pause of the last one', async (t) => {
  const { rig } = setup(t);
  rig.infoFails = 0;
  rigClient.connect();
  await settle();
  rigClient.disconnect();
  rig.infoFails = null;
  await goLive(rig);
  assert.equal(delivers(), true);
});

test('a plugin that no longer knows v3 is given up until the next connection', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.stateFails = 404;
  rig.infoFails = 404;
  rig.socket.emitClose();
  await settle();
  const requests = rig.requests.length;
  for (let i = 0; i < 5; i++) {
    rigClient.connect();
    await tick(2000);
  }
  assert.equal(rig.requests.length, requests + 1, 'one more /info');
  assert.equal(delivers(), false);
});

test('the default mode opens nothing, and switching back closes the connection', async (t) => {
  const { rig } = setup(t, useSettingsStore().$state.rigConnectionMode);
  settingsStore.rigConnectionMode = 'legacy';
  rigClient.connect();
  await settle();
  assert.equal(rig.requests.length, 0);

  settingsStore.rigConnectionMode = 'v3';
  await goLive(rig);
  settingsStore.rigConnectionMode = 'legacy';
  rigClient.connect();
  assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED);
  assert.equal(delivers(), false);
});

// --- outages that do not end at once ----------------------------------------------------------------

// One socket after the other opens and is lost before the state was read.
async function flap(rig, tick, seconds) {
  for (let i = 0; i < seconds * 10; i++) {
    await tick(100);
    if (rig.socket.readyState === FakeWebSocket.CONNECTING) {
      rig.socket.emitOpen();
      rig.socket.emitClose();
    }
  }
}

// The rig accepts the request but the answer never comes: axios gives up after the timeout.
function hangState(t) {
  const answer = rawHttp.get;
  t.mock.method(rawHttp, 'get', (url, config) =>
    url.endsWith('/state')
      ? new Promise((resolve, reject) =>
          setTimeout(() => reject(new Error('timeout')), config.timeout)
        )
      : answer(url, config)
  );
}

test('every request gives up after a while', async (t) => {
  const { rig } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  await settle();
  assert.deepEqual([rig.count('/info'), rig.count('/state')], [1, 2]);
  assert.deepEqual([...new Set(rig.timeouts)], [5000]);
});

test('the state was read once during the outage, then hangs: the polling takes over', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  await settle();
  assert.equal(delivers(), true);
  hangState(t);
  await tick(STATE_POLL_MS);
  await tick(5000);
  assert.equal(delivers(), false);
});

test('sockets that open and drop while the state hangs: the polling takes over', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  await settle();
  hangState(t);
  await flap(rig, tick, 8);
  assert.ok(rig.sockets.length > 3, 'several sockets came and went');
  assert.equal(delivers(), false);
  await flap(rig, tick, 60);
  assert.equal(delivers(), false);
});

test('sockets that open and drop do not cost a slow answer to /state', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  const answer = rawHttp.get;
  t.mock.method(rawHttp, 'get', async (url, config) => {
    const result = await answer(url, config);
    await new Promise((resolve) => setTimeout(resolve, 600));
    return result;
  });
  rig.topics = { camera: withTemperature(5) };
  rig.seq += 1;
  rig.socket.emitClose();
  await flap(rig, tick, 1);
  assert.equal(temperature(), 5);
  for (let value = 6; value < 12; value++) {
    rig.changeCamera(withTemperature(value), { lost: true });
    await flap(rig, tick, 3);
    assert.equal(temperature(), value);
    assert.equal(delivers(), true);
  }
});

test('a state never replaces a newer one of the same session', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  await tick(START_OVER_MS);
  const shown = watchTemperatures(t);
  rig.hold = 'answer';
  await rig.accept();
  rig.hold = null;
  // The event is still under way when the reading of the outage already contains it.
  rig.changeCamera(withTemperature(50), { lost: true });
  await tick(STATE_POLL_MS);
  await rig.release();
  assert.deepEqual(shown, [50]);

  // It goes on from the newer one: the late event is no news, the next one no gap.
  rig.send({
    ...fixture('events/camera.changed.nina.json'),
    session: rig.session,
    seq: rig.seq,
    data: withTemperature(49),
  });
  rig.changeCamera(withTemperature(51));
  assert.deepEqual(shown, [50, 51]);
  assert.equal(rig.socket.readyState, FakeWebSocket.OPEN);
});

// Counts what one minute costs. The pauses are 1, 2, 4, 8, 10, 10, ... s.
async function minuteOf(rig, tick, onSocket) {
  const before = [rig.requests.length, rig.sockets.length];
  for (let i = 0; i < 600; i++) {
    if (i % 20 === 0) rigClient.connect();
    await tick(100);
    if (rig.socket?.readyState === FakeWebSocket.CONNECTING) await onSocket();
  }
  return { requests: rig.requests.length - before[0], sockets: rig.sockets.length - before[1] };
}

test('/info is there but /state is not: asked again with a growing pause', async (t) => {
  const { rig, tick } = setup(t);
  rig.stateFails = 404;
  const { requests, sockets } = await minuteOf(rig, tick, () => rig.accept());
  assert.ok(sockets >= 4 && sockets <= 9, `${sockets} sockets`);
  assert.ok(requests <= sockets * 3, `${requests} requests`);
});

test('a server that accepts and closes at once is dialed with a growing pause', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  const { sockets } = await minuteOf(rig, tick, () => {
    rig.socket.emitOpen();
    rig.socket.emitClose();
  });
  assert.ok(sockets >= 6 && sockets <= 9, `${sockets} sockets`);
});

test('so is one that closes after the state was read; a live connection resets the pause', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  const { sockets } = await minuteOf(rig, tick, async () => {
    await rig.accept();
    assert.equal(delivers(), true);
    rig.socket.emitClose();
  });
  assert.ok(sockets >= 6 && sockets <= 9, `${sockets} sockets`);

  while (rig.socket.readyState !== FakeWebSocket.CONNECTING) await tick(1000);
  await rig.accept();
  rig.heartbeat();
  const dialed = rig.sockets.length;
  rig.socket.emitClose();
  await tick(START_OVER_MS - 1);
  assert.equal(rig.sockets.length, dialed);
  await tick(1);
  assert.equal(rig.sockets.length, dialed + 1);
});

test('a slow state with events coming in is waited for, silence is not', async (t) => {
  const { rig, tick } = setup(t);
  rig.hold = 'answer';
  rigClient.connect();
  await settle();
  await rig.accept();
  await tick(SILENCE_MS - 1);
  rig.heartbeat();
  await tick(SILENCE_MS - 1);
  assert.equal(rig.socket.readyState, FakeWebSocket.OPEN);
  await tick(1);
  assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED);
});

test('a reading of the outage that ends after disconnect() has no effect', async (t) => {
  const { rig, tick } = setup(t);
  for (const fails of [null, 404]) {
    rig.stateFails = null;
    rig.hold = null;
    await goLive(rig);
    rig.hold = 'answer';
    rig.stateFails = fails;
    rig.socket.emitClose();
    await settle();
    assert.equal(rig.held.length, 1);
    rigClient.disconnect();
    rigClient.connect();
    await settle();
    const socket = rig.socket;
    await rig.release();
    assert.equal(delivers(), false, 'the new connection has not read anything');
    assert.equal(socket.readyState, FakeWebSocket.CONNECTING, 'and goes on');
    rigClient.disconnect();
    await tick(STATE_POLL_MS);
  }
});

test('a late failure of a lost socket leaves the next one alone', async (t) => {
  const { rig, tick } = setup(t);
  rig.hold = 'answer';
  rig.stateFails = 0;
  await goLive(rig);
  rig.hold = null;
  rig.stateFails = null;
  rig.socket.emitClose();
  await tick(START_OVER_MS);
  await rig.accept();
  await rig.release();
  assert.equal(rig.socket.readyState, FakeWebSocket.OPEN);
  assert.equal(delivers(), true);
});

test('a loss just before the silence is noticed leaves the next socket its time', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  await tick(SILENCE_MS - START_OVER_MS - 1);
  rig.socket.emitClose();
  await tick(START_OVER_MS);
  await tick(1);
  assert.equal(rig.sockets.length, 2);
  assert.equal(rig.socket.readyState, FakeWebSocket.CONNECTING);
});

test('a gap among the events that waited for the state starts over', async (t) => {
  const { rig, tick } = setup(t);
  rig.hold = 'answer';
  await goLive(rig);
  rig.changeCamera(withTemperature(1), { lost: true });
  rig.changeCamera(withTemperature(2));
  rig.changeCamera(withTemperature(3));
  rig.hold = null;
  await rig.release();
  assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED);
  assert.equal(temperature(), 3);
  await tick(START_OVER_MS);
  assert.equal(rig.sockets.length, 2);
});

test('an older state is good enough when the newer one was given up', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  rig.socket.emitClose();
  await tick(START_OVER_MS);
  rig.hold = 'answer';
  await rig.accept();
  rig.hold = null;
  rig.changeCamera(withTemperature(50), { lost: true });
  await tick(STATE_POLL_MS);
  rig.stateFails = 500;
  await tick(STATE_POLL_MS);
  assert.equal(delivers(), false);
  await rig.release();
  assert.equal(delivers(), true);
});

test('an answer to /state that is no state is a failure', async (t) => {
  const { rig, tick } = setup(t);
  await goLive(rig);
  const valid = rig.state;
  const { session, seq, topics } = rig;
  for (const invalid of ['<!DOCTYPE html>', null, { session, seq }, { seq, topics }]) {
    rig.state = () => invalid;
    rig.socket.emitClose();
    await settle();
    assert.equal(delivers(), false, JSON.stringify(invalid));
    await tick(START_OVER_MS);
    await rig.accept();
    assert.equal(rig.socket.readyState, FakeWebSocket.CLOSED, 'does not go live with it');
    assert.equal(delivers(), false, JSON.stringify(invalid));
    rig.state = valid;
    await tick(START_OVER_MS * 2);
    await rig.accept();
    rig.heartbeat();
    assert.equal(delivers(), true);
  }
});

test('only "changed" carries the state of a topic', async (t) => {
  const { rig } = setup(t);
  await goLive(rig);
  rig.seq += 1;
  rig.send({
    session: rig.session,
    seq: rig.seq,
    topic: 'camera',
    type: 'downloadTimeout',
    data: { Connected: true },
  });
  assert.deepEqual(store.cameraInfo, CONNECTED);
  rig.changeCamera(withTemperature(1));
  assert.equal(temperature(), 1);
});

// The timers that are set and neither done nor cleared
function watchTimers(t) {
  const open = new Set();
  const { setTimeout: set, clearTimeout: clear } = globalThis;
  t.mock.method(globalThis, 'setTimeout', (run, ms) => {
    const id = set(() => {
      open.delete(id);
      run();
    }, ms);
    open.add(id);
    return id;
  });
  t.mock.method(globalThis, 'clearTimeout', (id) => {
    open.delete(id);
    clear(id);
  });
  return open;
}

test('after disconnect() no timer is left', async (t) => {
  const { rig, tick } = setup(t);
  const open = watchTimers(t);
  const situations = {
    live: () => {},
    'waiting to dial': () => rig.socket.emitClose(),
    'waiting to ask': () => {
      rig.stateFails = 404;
      rig.socket.emitClose();
    },
  };
  for (const [name, arrange] of Object.entries(situations)) {
    rig.stateFails = null;
    await goLive(rig);
    arrange();
    await settle();
    assert.ok(open.size > 0, name);
    rigClient.disconnect();
    assert.equal(open.size, 0, name);
    const before = [rig.requests.length, rig.sockets.length];
    await tick(60000);
    assert.deepEqual([rig.requests.length, rig.sockets.length], before, name);
  }
});
