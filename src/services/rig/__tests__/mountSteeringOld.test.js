// Steering the mount over the old sockets: the messages have to stay as they were before
// mountSteering.js. Recorded with the code from before it, so a difference is a change of behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, loadComponent, openApp, stores } from './realApp.js';

const MountPage = await loadComponent('@/components/mount/moveAxis.vue');
const SECOND = 1000;
const events = [{ Event: 'MOUNT-CONNECTED', Time: '2026-12-25T20:00:00' }];

/**
 * @param options of the rig, or the rig itself
 * @returns the page, and take(): what was sent since the last call
 */
async function openPage(t, options) {
  const rig = options.host ? options : addRig('a', { ...options, events });
  const app = await openApp(t, rig);
  stores.settings.mount.slewRate = 0.5;
  await app.wait(5 * SECOND);
  await app.show(MountPage);
  await app.wait(5 * SECOND);
  const socket = app.connection('mount');
  let seen = 0;
  const take = () => {
    const sent = socket.sent.slice(seen);
    seen = socket.sent.length;
    return sent;
  };
  return { app, page: app.pageState(), socket, take };
}
const escape = () => window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));

const WAYS = [
  {
    name: 'NINA',
    options: {},
    move: (direction, rate = 0.5) => JSON.stringify({ direction, rate }),
    stop: (direction) => [JSON.stringify({ direction, rate: 0 })],
    stopWithoutPress: [],
  },
  {
    name: 'PINS',
    options: { pins: true },
    move: (direction) => JSON.stringify({ direction }),
    stop: () => ['{"direction":"stop"}'],
    stopWithoutPress: ['{"direction":"stop"}'],
  },
];

for (const { name, options, move, stop, stopWithoutPress } of WAYS) {
  test(`${name}, old way: every message of a press`, async (t) => {
    const { app, page, take } = await openPage(t, options);
    page.sendCommand('north');
    page.sendCommand('north');
    await app.wait(1700, 100);
    assert.deepEqual(take(), [move('north'), move('north'), move('north')]);
    stores.settings.mount.slewRate = 1;
    await app.wait(800, 100);
    assert.deepEqual(take(), [move('north', 1)]);
    page.sendCommand('west');
    assert.deepEqual(take(), [...stop('north'), move('west', 1)]);
    page.sendStop(new Event('mouseup'));
    page.sendStop(new Event('mouseleave'));
    await app.wait(3 * SECOND);
    assert.deepEqual(take(), stop('west'));

    // The stop button, with and without a press
    page.sendCommand('east');
    page.sendStop(true);
    assert.deepEqual(take(), [move('east', 1), ...stop('east')]);
    page.sendStop(true);
    escape();
    assert.deepEqual(take(), [...stopWithoutPress, ...stopWithoutPress]);
  });

  test(`${name}, old way: what ends a press`, async (t) => {
    const { app, page, socket, take } = await openPage(t, options);
    const endsWith = async (end, expected) => {
      page.sendCommand('south');
      take();
      await end();
      await app.settle();
      assert.deepEqual(take(), expected);
      assert.equal(stores.mount.lastDirection, '');
    };
    await endsWith(() => window.dispatchEvent(new Event('blur')), stop('south'));
    await endsWith(() => window.dispatchEvent(new Event('pagehide')), stop('south'));
    await endsWith(() => socket.send({ Success: false, Error: 'refused' }), stop('south'));
    assert.equal(page.commandError, 'refused');
    await endsWith(() => (stores.api.mountInfo = { Connected: true, AtPark: true }), stop('south'));
    stores.api.mountInfo = { Connected: true, AtPark: false };

    // 30 s at most, with the one of the start 38 moves
    page.sendCommand('south');
    assert.equal(page.commandError, '');
    await app.wait(40 * SECOND, 200);
    const sent = take();
    assert.deepEqual([sent.length, sent.at(-1)], [39, stop('south')[0]]);

    await endsWith(() => app.show(null), stop('south'));
    assert.equal(stores.mount.wsIsConnected, false);
  });

  test(`${name}, old way: the connection is lost during a press`, async (t) => {
    const { app, page, socket, take } = await openPage(t, options);
    page.sendCommand('north');
    take();
    socket.drop();
    await app.settle();
    assert.equal(stores.mount.lastDirection, '');
    await app.wait(5 * SECOND, 100);
    const next = app.connection('mount');
    assert.notEqual(next, socket);
    assert.deepEqual([take(), next.sent], [[], []]);
    page.sendCommand('north');
    assert.deepEqual(next.sent, [move('north')]);
  });

  test(`${name}, old way: a press right after a resume, before the new socket is open`, async (t) => {
    const rig = addRig('a', { ...options, events });
    const { app, page, socket } = await openPage(t, rig);
    await app.background();
    rig.ignores = ['mount'];
    await app.foreground();
    await app.wait(500, 100);
    const next = app.connection('mount');
    assert.notEqual(next, socket);
    assert.ok(next.isPending());
    // A browser closes the old socket later, when nobody listens to it any more.
    stores.mount.wsIsConnected = true;
    page.sendCommand('north');
    rig.ignores = [];
    await app.settle();
    assert.equal(stores.mount.wsIsConnected, true);
    await app.wait(35 * SECOND, 200);
    assert.deepEqual(next.sent, []);
    assert.equal(stores.mount.lastDirection, '');
    page.sendCommand('north');
    assert.deepEqual(next.sent, [move('north')]);
  });
}
