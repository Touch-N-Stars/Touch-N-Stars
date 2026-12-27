// Steering the mount over /ws/mount, see CONTRACT.md, "What a client has to do". The real page runs
// against a simulated plugin, see createSteering() in realApp.js. The old way: mountSteeringOld.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, loadComponent, openApp, stores } from './realApp.js';
import apiService from '@/services/apiService';
import { STATE_TIMEOUT_MS, STOP_VALID_MS } from '../mountSocket.js';

const MountPage = await loadComponent('@/components/mount/moveAxis.vue');
const SECOND = 1000;
const events = [{ Event: 'MOUNT-CONNECTED', Time: '2026-12-25T20:00:00' }];
const NOT_PARKED = { Connected: true, AtPark: false };
function addMount(host, options) {
  const rig = addRig(host, { ...options, events });
  rig.v3.change('mount', NOT_PARKED);
  return rig;
}
const addNina = (host = 'a') => addMount(host);

async function openPage(t, rig, { mode = 'v3' } = {}) {
  const app = await openApp(t, rig, { mode });
  stores.settings.mount.slewRate = 0.5;
  await app.wait(5 * SECOND);
  await app.show(MountPage);
  await app.settle();
  const seen = new Map();
  return {
    app,
    page: app.pageState(),
    socket: app.connection('mount'),
    /** What was sent over the newest connection, or the given one, since the last call. */
    take(socket = app.connection('mount')) {
      const from = seen.get(socket) ?? 0;
      seen.set(socket, socket.sent.length);
      return socket.sent.slice(from).map((text) => JSON.parse(text));
    },
    async press(direction) {
      app.pageState().sendCommand(direction);
      await app.settle();
    },
  };
}
const dispatch = (type, fields) => window.dispatchEvent(Object.assign(new Event(type), fields));
const escape = (fields) => dispatch('keydown', { key: 'Escape', ...fields });
const isStopReported = () =>
  stores.toasts.newMessage && /did not reach the rig/.test(stores.toasts.message);
const typesOf = (messages) => messages.map(({ type }) => type);
/** The messages of one press must have the same number: returns it. */
function numberOf(messages) {
  assert.equal(new Set(messages.map(({ press }) => press)).size, 1);
  return messages[0].press;
}

test('NINA: a press is a move with its rate, holds and a release', async (t) => {
  const { app, page, socket, take, press } = await openPage(t, addNina());
  assert.equal(socket.path, '/ws/mount');
  await press('north');
  await app.wait(1700, 100);
  page.sendStop();
  const messages = take();
  const number = numberOf(messages);
  assert.deepEqual(messages, [
    { type: 'move', press: number, direction: 'north', rate: 0.5 },
    { type: 'hold', press: number },
    { type: 'hold', press: number },
    { type: 'release', press: number },
  ]);
  // Every press has a new number, a change of direction no release.
  await press('east');
  await press('south');
  page.sendStop(new Event('mouseup'));
  page.sendStop(new Event('mouseleave'));
  await app.wait(3 * SECOND);
  assert.deepEqual(take(), [
    { type: 'move', press: number + 1, direction: 'east', rate: 0.5 },
    { type: 'move', press: number + 2, direction: 'south', rate: 0.5 },
    { type: 'release', press: number + 2 },
  ]);
});

test('the button left behind loses the focus after the new press has begun', async (t) => {
  const { page, take, press } = await openPage(t, addNina());
  await press('north');
  page.sendStop();
  await press('east');
  page.handleBlur('north');
  assert.deepEqual(typesOf(take()), ['move', 'release', 'move']);
  assert.equal(stores.mount.lastDirection, 'east');
  // Its own press still ends with the focus.
  page.handleBlur('east');
  assert.deepEqual(typesOf(take()), ['release']);
});

test('PINS: a move has no rate', async (t) => {
  const { take, press } = await openPage(t, addMount('a', { pins: true }));
  await press('west');
  assert.deepEqual(Object.keys(take()[0]), ['type', 'press', 'direction']);
});

test('nothing is sent before the first state', async (t) => {
  const rig = addNina();
  rig.steering.isAnswering = false;
  const { page, socket, take, press } = await openPage(t, rig);
  assert.ok(socket.isOpen());
  assert.equal(stores.mount.wsIsConnected, false);
  await press('north');
  page.sendStop(true);
  assert.deepEqual(take(), []);
  assert.equal(stores.mount.lastDirection, '');
  rig.steering.say(socket, { state: 'idle', yours: false });
  assert.equal(stores.mount.wsIsConnected, true);
  // The stop button counts, the direction does not.
  assert.deepEqual(typesOf(take()), ['stop']);
});

test('the stop button always stops, a press or not', async (t) => {
  const { page, take, press } = await openPage(t, addNina());
  page.sendStop(true);
  await press('north');
  const [, { press: number }] = take();
  page.sendStop(true);
  page.sendStop(true);
  assert.deepEqual(take(), [
    { type: 'stop', press: number },
    { type: 'stop', press: number },
  ]);
  assert.equal(stores.mount.lastDirection, '');
});

test('Escape ends a press and does nothing without one, also not later', async (t) => {
  const { app, socket, take, press } = await openPage(t, addNina());
  escape();
  await press('north');
  escape({ repeat: true });
  assert.equal(stores.mount.lastDirection, 'north');
  escape();
  escape();
  assert.deepEqual(typesOf(take()), ['move', 'release']);
  assert.equal(stores.mount.lastDirection, '');
  socket.drop();
  escape();
  await app.wait(5 * SECOND);
  assert.equal(stores.mount.wsIsConnected, true);
  assert.deepEqual(take(), []);
});

test('only the pointer that presses ends the press when it is canceled', async (t) => {
  const { take, press } = await openPage(t, addNina());
  dispatch('pointerdown', { pointerId: 1 });
  await press('north');
  dispatch('pointerdown', { pointerId: 2 });
  dispatch('pointercancel', { pointerId: 2 });
  assert.deepEqual(typesOf(take()), ['move']);
  dispatch('pointercancel', { pointerId: 1 });
  assert.deepEqual(typesOf(take()), ['release']);
});

test('what ends a press releases it', async (t) => {
  const rig = addNina();
  const { app, take, press } = await openPage(t, rig);
  const endsWith = async (end) => {
    await press('south');
    assert.deepEqual(typesOf(take()), ['move']);
    await end();
    await app.settle();
    assert.deepEqual(typesOf(take()), ['release']);
    assert.equal(stores.mount.lastDirection, '');
  };
  await endsWith(() => window.dispatchEvent(new Event('blur')));
  await endsWith(() => window.dispatchEvent(new Event('pagehide')));
  await endsWith(() => rig.v3.change('mount', { ...NOT_PARKED, AtPark: true }));
  await press('north');
  assert.deepEqual(take(), []);
  rig.v3.change('mount', NOT_PARKED);
  await endsWith(() => rig.v3.change('mount', { Connected: false }));
  rig.v3.change('mount', NOT_PARKED);
  await app.settle();
  const socket = app.connection('mount');
  await press('south');
  take();
  await app.show(null);
  assert.deepEqual(typesOf(take(socket)), ['release']);
  assert.equal(socket.isOpen(), false);
});

test('the app goes to the background during a press', async (t) => {
  const { app, socket, take, press } = await openPage(t, addNina());
  await press('south');
  take();
  await app.background();
  assert.deepEqual(typesOf(take(socket)), ['release']);
  await app.wait(60 * SECOND);
  await app.foreground();
  await app.wait(5 * SECOND);
  assert.notEqual(app.connection('mount'), socket);
  assert.deepEqual(take(), []);
  assert.equal(stores.mount.wsIsConnected, true);
});

test('an error ends the press, and only a new one moves again', async (t) => {
  const rig = addNina();
  const { app, page, take, press } = await openPage(t, rig);
  rig.steering.refuses = 'mount.parked';
  page.sendCommand('north');
  assert.equal(stores.mount.lastDirection, 'north');
  await app.settle();
  assert.equal(stores.mount.lastDirection, '');
  assert.equal(page.commandError, 'The mount is parked.');
  await app.wait(5 * SECOND);
  page.sendStop();
  assert.deepEqual(typesOf(take()), ['move']);
  rig.steering.refuses = null;
  await press('north');
  assert.equal(page.commandError, '');
  assert.equal(stores.mount.lastDirection, 'north');
});

test('errors about something else do not end the press', async (t) => {
  const { page, socket, take, press } = await openPage(t, addNina());
  await press('north');
  const [{ press: number }] = take();
  socket.send({ type: 'error', code: 'mount.holdTimeout', message: 'late', press: number - 1 });
  assert.equal(page.commandError, '');
  socket.send({ type: 'error', code: 'mount.stopNotConfirmed', message: 'still moving' });
  assert.match(page.commandError, /not certain/);
  assert.equal(stores.mount.lastDirection, 'north');
});

test('the rig ends the press without an error, e.g. another client stops', async (t) => {
  const { app, socket, take, press } = await openPage(t, addNina());
  await press('north');
  assert.equal(stores.mount.lastDirection, 'north');
  take();
  socket.send({ type: 'state', state: 'stopping', yours: false });
  assert.equal(stores.mount.lastDirection, '');
  await app.wait(2 * SECOND);
  assert.deepEqual(take(), []);
});

test('a state from before the press does not end it', async (t) => {
  const { socket, page } = await openPage(t, addNina());
  page.sendCommand('north');
  socket.send({ type: 'state', state: 'idle', yours: false });
  assert.equal(stores.mount.lastDirection, 'north');
});

test('another client steers: our buttons stay dark, our stop button works', async (t) => {
  const rig = addNina();
  const { page, socket, take } = await openPage(t, rig);
  rig.steering.pressElsewhere('east');
  rig.steering.say(socket, rig.steering.stateFor(socket));
  assert.equal(stores.mount.lastDirection, '');
  page.sendStop(true);
  assert.deepEqual(typesOf(take()), ['stop']);
});

test('the connection is lost during a press: it is over, and nothing is repeated', async (t) => {
  const { app, page, socket, take, press } = await openPage(t, addNina());
  await press('north');
  assert.equal(stores.mount.lastDirection, 'north');
  socket.drop();
  assert.equal(stores.mount.lastDirection, '');
  assert.equal(stores.mount.wsIsConnected, false);
  await app.wait(5 * SECOND);
  assert.notEqual(app.connection('mount'), socket);
  page.sendStop();
  assert.deepEqual(take(), []);
  await press('north');
  assert.equal(stores.mount.lastDirection, 'north');
});

test('no state for 1.5 s: a new connection, and the stop is sent again', async (t) => {
  const rig = addNina();
  const { app, page, socket, take, press } = await openPage(t, rig);
  await press('north');
  rig.steering.isAnswering = false;
  await app.wait(800, 100);
  page.sendStop(true);
  assert.deepEqual(typesOf(take(socket)), ['move', 'hold', 'stop']);
  await app.wait(STATE_TIMEOUT_MS - 100, 100);
  rig.steering.isAnswering = true;
  await app.wait(SECOND, 100);
  assert.equal(socket.isOpen(), false);
  assert.deepEqual(typesOf(take()), ['stop']);
  // Late, from the connection before
  socket.send({ type: 'state', state: 'moving', direction: 'north', yours: true, press: 1 });
  assert.equal(stores.mount.lastDirection, '');
  // Confirmed now
  app.connection('mount').drop();
  await app.wait(3 * SECOND);
  assert.deepEqual(take(), []);
});

test('a missing answer is noticed although the one before still came', async (t) => {
  const rig = addNina();
  const { app, page, socket, press } = await openPage(t, rig);
  await press('north');
  page.sendCommand('south');
  page.sendStop(true);
  rig.steering.isAnswering = false;
  socket.unread.length = 0;
  socket.send({ type: 'state', state: 'idle', yours: false });
  await app.wait(2 * SECOND, 100);
  assert.equal(socket.isOpen(), false);
  rig.steering.isAnswering = true;
  await app.wait(3 * SECOND);
  assert.deepEqual(typesOf(app.connection('mount').sent.map(JSON.parse)), ['stop']);
});

test('the page is left before the stop has arrived: it is sent all the same', async (t) => {
  const rig = addNina();
  const { app, page, socket, take } = await openPage(t, rig);
  socket.drop();
  page.sendStop(true);
  await app.show(null);
  await app.wait(5 * SECOND, 100);
  assert.deepEqual(typesOf(take()), ['stop']);
  assert.equal(app.connection('mount').isOpen(), false);
  assert.equal(stores.mount.wsIsConnected, false);
  await app.wait(STOP_VALID_MS);
  assert.equal(stores.toasts.newMessage, false);
});

test('the page is left while the answer to the stop is still missing', async (t) => {
  const { app, page, socket, take } = await openPage(t, addNina());
  page.sendStop(true);
  page.sendStop();
  await app.show(null);
  await app.wait(2 * SECOND, 100);
  assert.deepEqual(typesOf(take()), ['stop']);
  assert.equal(app.connection('mount'), socket);
  assert.equal(socket.isOpen(), false);
  assert.equal(stores.toasts.newMessage, false);
});

test('the page is left and the stop cannot be sent: the user is told', async (t) => {
  const rig = addNina();
  const { app, page } = await openPage(t, rig);
  rig.refuses = ['mount'];
  await app.settle();
  page.sendStop(true);
  await app.show(null);
  await app.wait(STOP_VALID_MS - SECOND);
  assert.equal(isStopReported(), false);
  await app.wait(2 * SECOND);
  assert.equal(isStopReported(), true);
  assert.equal(stores.toasts.autoClose, false);
  rig.refuses = [];
  await app.wait(20 * SECOND);
  assert.equal(app.openConnections().includes('mount a'), false);
});

test('the page is opened again meanwhile: one stop, and the socket stays', async (t) => {
  const { app, page, socket, take } = await openPage(t, addNina());
  socket.drop();
  page.sendStop(true);
  await app.show(null);
  await app.show(MountPage);
  await app.wait(5 * SECOND);
  assert.deepEqual(typesOf(take()), ['stop']);
  assert.equal(stores.mount.wsIsConnected, true);
  assert.equal(stores.toasts.newMessage, false);
});

test('another rig is chosen before the stop has arrived: told, not sent there', async (t) => {
  addNina('b');
  const { app, page, socket } = await openPage(t, addNina('a'));
  socket.drop();
  page.sendStop(true);
  stores.settings.resetSetupWizard();
  stores.settings.setActiveConnection('b', 5000, { allowReload: false });
  assert.equal(isStopReported(), true);
  await app.wait(20 * SECOND);
  const second = app.connection('mount');
  assert.deepEqual([second.host, second.isOpen(), second.sent], ['b', true, []]);
});

for (const [name, move] of [
  ['slew', () => apiService.slewAndCenter(1, 2)],
  ['slew and center', () => apiService.slewAndCenter(1, 2, true)],
  ['park', () => apiService.mountAction('park')],
  ['way home', () => apiService.mountAction('home')],
  ['end of the night', () => apiService.secureObservatoryStart()],
]) {
  test(`a stop that waits does not abort a newer movement: ${name}`, async (t) => {
    const { app, page, socket, take } = await openPage(t, addNina());
    socket.drop();
    page.sendStop(true);
    // Neither of them moves the mount.
    apiService.mountAction('info');
    apiService.secureObservatoryStatus();
    // Its answer comes when the mount is there
    move();
    await app.settle();
    await app.wait(STOP_VALID_MS + 5 * SECOND);
    assert.equal(stores.mount.wsIsConnected, true);
    assert.deepEqual(take(), []);
    assert.equal(stores.toasts.newMessage, false);
  });
}

test('a stop that waits outlives what does not move the mount', async (t) => {
  const { app, page, socket, take } = await openPage(t, addNina());
  socket.drop();
  page.sendStop(true);
  await apiService.mountAction('info');
  await apiService.secureObservatoryStatus();
  await apiService.slewStop();
  await app.wait(5 * SECOND);
  assert.deepEqual(typesOf(take()), ['stop']);
});

test('a new press replaces a stop that was not answered', async (t) => {
  const rig = addNina();
  const { app, page, take, press } = await openPage(t, rig);
  rig.steering.isAnswering = false;
  page.sendStop(true);
  await press('north');
  assert.deepEqual(typesOf(take()), ['stop', 'move']);
  rig.steering.isAnswering = true;
  app.connection('mount').drop();
  await app.wait(5 * SECOND);
  assert.equal(stores.mount.wsIsConnected, true);
  assert.deepEqual(take(), []);
});

test('a stop that is too old is not sent any more, the user is told', async (t) => {
  const rig = addNina();
  const { app, page, socket, take } = await openPage(t, rig);
  rig.refuses = ['mount'];
  await app.settle();
  assert.equal(socket.isOpen(), false);
  page.sendStop(true);
  await app.wait(STOP_VALID_MS + SECOND);
  assert.equal(isStopReported(), true);
  rig.refuses = [];
  await app.wait(20 * SECOND);
  assert.deepEqual(take(), []);
});

test('another rig during a press: the old one gets the release, the new one nothing', async (t) => {
  addNina('b');
  const { app, socket, take, press } = await openPage(t, addNina('a'));
  await press('north');
  take();
  stores.settings.resetSetupWizard();
  stores.settings.setActiveConnection('b', 5000, { allowReload: false });
  assert.deepEqual(typesOf(take(socket)), ['release']);
  assert.equal(stores.mount.lastDirection, '');
  await app.wait(20 * SECOND);
  const second = app.connection('mount');
  assert.deepEqual([second.host, second.path, second.sent], ['b', '/ws/mount', []]);
  assert.equal(stores.mount.wsIsConnected, true);
});

test('another rig without the new socket is steered the old way', async (t) => {
  const old = addNina('b');
  old.v3.isThere = false;
  const { app, press } = await openPage(t, addNina('a'));
  stores.settings.resetSetupWizard();
  stores.settings.setActiveConnection('b', 5000, { allowReload: false });
  await app.wait(20 * SECOND);
  const second = app.connection('mount');
  assert.deepEqual([second.host, second.path], ['b', '/v2/mount']);
  await press('north');
  assert.deepEqual(second.sent, ['{"direction":"north","rate":0.5}']);
});

test('the mode is changed during a press', async (t) => {
  const { app, socket, take, press } = await openPage(t, addNina());
  await press('north');
  take();
  stores.settings.rigConnectionMode = 'legacy';
  await app.wait(3 * SECOND);
  assert.deepEqual(typesOf(take(socket)).at(-1), 'release');
  assert.equal(socket.isOpen(), false);
  const old = app.connection('mount');
  assert.equal(old.path, '/v2/mount');
  assert.equal(stores.mount.lastDirection, '');
  await press('north');
  stores.settings.rigConnectionMode = 'v3';
  await app.wait(3 * SECOND);
  assert.equal(old.sent.at(-1), '{"direction":"north","rate":0}');
  assert.equal(old.isOpen(), false);
  assert.equal(app.connection('mount').path, '/ws/mount');
  assert.deepEqual(take(), []);
});

test('30 s are the longest press', async (t) => {
  const { app, take, press } = await openPage(t, addNina());
  await press('north');
  await app.wait(31 * SECOND, 200);
  assert.equal(take().at(-1).type, 'release');
  assert.equal(stores.mount.lastDirection, '');
});
