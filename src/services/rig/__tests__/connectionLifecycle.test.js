// What opens and closes the connections to a rig, and in which order. Recorded with the code from
// before the connections got one owner, so a difference here is a change of behavior. The real
// App.vue runs against simulated rigs, see realApp.js. S numbers: docs/rebuild/TESTING.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, loadComponent, openApp, stores } from './realApp.js';

const MountPage = await loadComponent('@/components/mount/moveAxis.vue');
const TppaPage = await loadComponent('@/components/tppa/TppaPage.vue');
const LiveStackPage = await loadComponent('@/plugins/livestack/views/LiveStack.vue');

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const connected = (device) => ({ Event: `${device}-CONNECTED`, Time: '2026-12-25T20:00:00' });
const addNina = (host) => addRig(host, { events: [connected('MOUNT')] });
const addPins = (host) =>
  addRig(host, {
    pins: true,
    guiderId: 'InternalGuider',
    events: [connected('MOUNT'), connected('GUIDER')],
  });

const list = (text) =>
  text
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
/**
 * @param {string} happened everything since the last call, in this order
 * @param {string} open what is open afterwards, sorted: shows what was opened twice or left open
 */
function expect(app, happened, open) {
  assert.deepEqual(app.takeLog(), list(happened));
  assert.deepEqual(app.openConnections(), list(open));
}
const ALL_OF_PINS = `dialogs a, events a, messageboxes a, mount a, nativeGuider a, notifications a,
  progress a, tppa a`;

/** Connected, the TPPA page was visited and the page for manual slewing is open. */
async function openWithPages(t, rig, options) {
  const app = await openApp(t, rig, options);
  await app.wait(5 * SECOND);
  await app.show(TppaPage);
  await app.show(MountPage);
  app.takeLog();
  return app;
}
const switchTo = (host) => stores.settings.setActiveConnection(host, 5000, { allowReload: false });

// --- Freshly loaded: has to stay the first test, see openApp() ----------------

// FEHLERLISTE.md no. 53
test('known bug: the first resume opens TPPA and manual slewing although no page used them', async (t) => {
  const app = await openApp(t, addNina('a'));
  await app.wait(5 * SECOND);
  assert.deepEqual(app.openConnections(), ['events a']);
  app.takeLog();
  await app.background();
  await app.foreground();
  await app.wait(5 * SECOND);
  expect(
    app,
    `close events a, eventsConnected=false, dialogPolling=false, reachable=false, open tppa a,
    open mount a, open events a, mountConnected=true, eventsConnected=true, reachable=true,
    dialogPolling=true`,
    'events a, mount a, tppa a'
  );
});

// --- S1, S5: opening, closing and opening again ------------------------------

test('PINS: opening the app opens every connection once, closing and reopening it too', async (t) => {
  const app = await openApp(t, addPins('a'));
  await app.wait(MINUTE);
  const opened = `open progress a, open events a, eventsConnected=true, open notifications a,
    reachable=true, open dialogs a, open nativeGuider a, dialogsConnected=true,
    open messageboxes a, messageboxesConnected=true`;
  const open = 'dialogs a, events a, messageboxes a, nativeGuider a, notifications a, progress a';
  expect(app, opened, open);

  // Only a test closes App.vue like this. In reality the page goes away and takes the native
  // guider's feed along, which belongs to a watcher that is gone by now.
  await app.close();
  expect(
    app,
    `close events a, eventsConnected=false, close notifications a, close dialogs a,
    dialogsConnected=false, close messageboxes a, messageboxesConnected=false, reachable=false,
    close progress a`,
    'nativeGuider a'
  );
  await app.open();
  await app.wait(5 * SECOND);
  expect(app, opened.replace('open nativeGuider a,', ''), open);
});

test('NINA: opening, closing and reopening the app', async (t) => {
  const app = await openApp(t, addNina('a'));
  await app.wait(MINUTE);
  const opened = 'open events a, eventsConnected=true, reachable=true, dialogPolling=true';
  expect(app, opened, 'events a');

  await app.close();
  await app.wait(MINUTE);
  expect(app, 'close events a, eventsConnected=false, dialogPolling=false, reachable=false', '');
  await app.open();
  await app.wait(5 * SECOND);
  expect(app, opened, 'events a');
});

test('manual slewing is connected while its page is open, TPPA from its first page on', async (t) => {
  const app = await openApp(t, addNina('a'));
  await app.wait(5 * SECOND);
  app.takeLog();
  await app.show(TppaPage);
  expect(app, 'open tppa a', 'events a, tppa a');
  await app.show(MountPage);
  expect(app, 'open mount a, mountConnected=true', 'events a, mount a, tppa a');
  await app.show(TppaPage);
  expect(app, 'mountConnected=false, close mount a', 'events a, tppa a');
});

test('PINS that is recognized late: the dialogs move from polling to the hub', async (t) => {
  const rig = addNina('a');
  const app = await openApp(t, rig);
  await app.wait(5 * SECOND);
  app.takeLog();
  rig.pins = true;
  await app.wait(20 * SECOND);
  expect(
    app,
    `dialogPolling=false, open dialogs a, open progress a, open notifications a,
    dialogsConnected=true, open messageboxes a, messageboxesConnected=true`,
    'dialogs a, events a, messageboxes a, notifications a, progress a'
  );
});

// --- S3: background ----------------------------------------------------------

test('PINS: background and back', async (t) => {
  const app = await openWithPages(t, addPins('a'));
  await app.background();
  await app.wait(15 * MINUTE, 5 * SECOND);
  expect(
    app,
    'close events a, eventsConnected=false, close notifications a',
    'dialogs a, messageboxes a, mount a, nativeGuider a, progress a, tppa a'
  );
  await app.foreground();
  await app.wait(5 * SECOND);
  expect(
    app,
    `reachable=false, close tppa a, open tppa a, close mount a, mountConnected=false,
    open mount a, close nativeGuider a, open nativeGuider a, open events a, mountConnected=true,
    eventsConnected=true, open notifications a, reachable=true`,
    ALL_OF_PINS
  );
});

test('NINA: background and back', async (t) => {
  const app = await openWithPages(t, addNina('a'));
  await app.background();
  await app.wait(15 * MINUTE, 5 * SECOND);
  expect(app, 'close events a, eventsConnected=false, dialogPolling=false', 'mount a, tppa a');
  await app.foreground();
  await app.wait(5 * SECOND);
  expect(
    app,
    `reachable=false, close tppa a, open tppa a, close mount a, mountConnected=false,
    open mount a, open events a, mountConnected=true, eventsConnected=true, reachable=true,
    dialogPolling=true`,
    'events a, mount a, tppa a'
  );
});

test('the network goes while the app is in the background and is back later than the app', async (t) => {
  const rig = addPins('a');
  const app = await openWithPages(t, rig);
  await app.background();
  rig.state = 'silent';
  await app.wait(2 * MINUTE);
  app.takeLog();
  await app.foreground();
  await app.wait(30 * SECOND);
  // On its own the dialog hub would come back; until the rig is known again they are polled
  expect(
    app,
    `reachable=false, close tppa a, open tppa a, close mount a, mountConnected=false,
    open mount a, close nativeGuider a, open nativeGuider a, close mount a, close tppa a,
    close progress a, close dialogs a, close messageboxes a, close nativeGuider a,
    dialogPolling=true`,
    ''
  );
  rig.state = 'up';
  await app.wait(20 * SECOND);
  expect(
    app,
    `open progress a, open events a, eventsConnected=true, open notifications a, reachable=true,
    dialogPolling=false, open dialogs a, open mount a, open nativeGuider a, mountConnected=true,
    dialogsConnected=true, open messageboxes a, messageboxesConnected=true`,
    'dialogs a, events a, messageboxes a, mount a, nativeGuider a, notifications a, progress a'
  );
});

// FEHLERLISTE.md no. 29
test('known bug: what a resume opened stays open when the app goes away again meanwhile', async (t) => {
  const rig = addPins('a');
  const app = await openWithPages(t, rig);
  await app.background();
  rig.hold('/v2/api/equipment/guider/info');
  await app.foreground();
  await app.wait(500);
  app.takeLog();

  await app.background();
  rig.release('/v2/api/equipment/guider/info');
  await app.wait(MINUTE);
  expect(app, '', ALL_OF_PINS);

  // The next return cleans up: one of each again
  await app.foreground();
  await app.wait(5 * SECOND);
  expect(
    app,
    `reachable=false, close events a, eventsConnected=false, close tppa a, open tppa a,
    close mount a, mountConnected=false, open mount a, close nativeGuider a, open nativeGuider a,
    open events a, mountConnected=true, eventsConnected=true, reachable=true`,
    ALL_OF_PINS
  );
});

// FEHLERLISTE.md no. 28
test('background during the first contact: the polling starts only back in the app', async (t) => {
  const rig = addNina('a');
  rig.hold('/api/version');
  const app = await openApp(t, rig);
  await app.background();
  rig.release('/api/version');
  await app.wait(MINUTE);
  assert.equal(stores.dialogs.isPolling, false);
  assert.equal(stores.api._infoPoller?.isRunning() ?? false, false);

  await app.foreground();
  await app.wait(5 * SECOND);
  assert.equal(stores.dialogs.isPolling, true);
  assert.equal(stores.api._infoPoller.isRunning(), true);
  assert.deepEqual(app.openConnections(), ['events a']);
});

// --- S6: network lost --------------------------------------------------------

for (const [name, addHost, open] of [
  ['PINS', addPins, ALL_OF_PINS],
  ['NINA', addNina, 'events a, mount a, tppa a'],
]) {
  test(`${name}: 5 s without network change nothing`, async (t) => {
    const rig = addHost('a');
    const app = await openWithPages(t, rig);
    rig.state = 'silent';
    await app.wait(5 * SECOND);
    rig.state = 'up';
    await app.wait(MINUTE);
    expect(app, '', open);
  });
}

test('PINS: 2 min without network', async (t) => {
  const rig = addPins('a');
  const app = await openWithPages(t, rig);
  rig.state = 'silent';
  await app.wait(2 * MINUTE);
  expect(
    app,
    // The feed of the guider is dialed anew after 25 s of silence.
    `close nativeGuider a, open nativeGuider a, dialogsConnected=false,
    messageboxesConnected=false, close nativeGuider a, reachable=false, eventsConnected=false,
    close events a, mountConnected=false, close mount a, close tppa a, close notifications a,
    close progress a, close dialogs a, close messageboxes a`,
    ''
  );
  rig.state = 'up';
  await app.wait(20 * SECOND);
  expect(
    app,
    `open progress a, open events a, eventsConnected=true, open notifications a, reachable=true,
    open dialogs a, open mount a, open nativeGuider a, mountConnected=true, dialogsConnected=true,
    open messageboxes a, messageboxesConnected=true`,
    `dialogs a, events a, messageboxes a, mount a, nativeGuider a, notifications a, progress a`
  );
});

test('NINA: 2 min without network', async (t) => {
  const rig = addNina('a');
  const app = await openWithPages(t, rig);
  rig.state = 'silent';
  await app.wait(2 * MINUTE);
  expect(
    app,
    `reachable=false, eventsConnected=false, close events a, mountConnected=false, close mount a,
    close tppa a`,
    ''
  );
  rig.state = 'up';
  await app.wait(20 * SECOND);
  expect(
    app,
    'open events a, eventsConnected=true, reachable=true, open mount a, mountConnected=true',
    'events a, mount a'
  );
});

// --- S9: backend gone and back -----------------------------------------------

test('PINS is restarted', async (t) => {
  const rig = addPins('a');
  const app = await openWithPages(t, rig);
  rig.state = 'refusing';
  await app.wait(2 * MINUTE);
  const attempt = 'open events a, open tppa a, open mount a';
  expect(
    app,
    `eventsConnected=false, dialogsConnected=false, messageboxesConnected=false,
    mountConnected=false, ${attempt}, open nativeGuider a, ${attempt}, open nativeGuider a,
    ${attempt}, reachable=false, close notifications a, close progress a, close dialogs a,
    close messageboxes a`,
    ''
  );
  rig.state = 'up';
  await app.wait(20 * SECOND);
  expect(
    app,
    `open progress a, open events a, eventsConnected=true, open notifications a, reachable=true,
    open dialogs a, open mount a, open nativeGuider a, mountConnected=true, dialogsConnected=true,
    open messageboxes a, messageboxesConnected=true`,
    `dialogs a, events a, messageboxes a, mount a, nativeGuider a, notifications a, progress a`
  );
});

test('NINA is restarted', async (t) => {
  const rig = addNina('a');
  const app = await openWithPages(t, rig);
  rig.state = 'refusing';
  await app.wait(2 * MINUTE);
  const attempt = 'open events a, open tppa a, open mount a';
  expect(
    app,
    `eventsConnected=false, mountConnected=false, ${attempt}, ${attempt}, ${attempt},
    reachable=false`,
    ''
  );
  rig.state = 'up';
  await app.wait(20 * SECOND);
  expect(
    app,
    'open events a, eventsConnected=true, reachable=true, open mount a, mountConnected=true',
    'events a, mount a'
  );
});

test('only the event socket is refused: after six passes all are closed and opened anew', async (t) => {
  const rig = addPins('a');
  const app = await openWithPages(t, rig);
  rig.refuses = ['events'];
  await app.wait(20 * SECOND);
  // How often the event socket was dialed meanwhile says nothing about the order
  const others = app.takeLog().filter((entry) => entry !== 'open events a');
  assert.deepEqual(
    others,
    list(`eventsConnected=false, reachable=false, mountConnected=false, close mount a, close tppa a,
    close notifications a, close progress a, close dialogs a, close messageboxes a,
    close nativeGuider a, dialogsConnected=false, messageboxesConnected=false, open progress a,
    open notifications a`)
  );
  rig.refuses = [];
  await app.wait(20 * SECOND);
  expect(
    app,
    `open events a, eventsConnected=true, reachable=true, open dialogs a, open mount a,
    open nativeGuider a, mountConnected=true, dialogsConnected=true, open messageboxes a,
    messageboxesConnected=true`,
    'dialogs a, events a, messageboxes a, mount a, nativeGuider a, notifications a, progress a'
  );
});

test('an event socket that looks open but stays silent is replaced', async (t) => {
  const app = await openApp(t, addNina('a'));
  await app.wait(5 * SECOND);
  app.takeLog();
  await app.wait(30 * SECOND);
  expect(app, '', 'events a');
  await app.wait(1.5 * MINUTE);
  // Not the store writes: a browser reports the close of the replaced socket later or never
  const happened = app.takeLog().filter((entry) => entry.endsWith('events a'));
  assert.deepEqual(happened, ['close events a', 'open events a']);
  assert.deepEqual(app.openConnections(), ['events a']);
});

test('PINS is restarted in the background: back in the app the hubs do not wait for their next attempt', async (t) => {
  const rig = addPins('a');
  const app = await openWithPages(t, rig);
  await app.background();
  rig.state = 'refusing';
  await app.wait(20 * SECOND);
  rig.state = 'up';
  app.takeLog();
  await app.foreground();
  await app.wait(5 * SECOND);
  expect(
    app,
    `reachable=false, open tppa a, open mount a, open nativeGuider a, open events a,
    mountConnected=true, eventsConnected=true, open notifications a, reachable=true,
    close dialogs a, open dialogs a, close progress a, open progress a, dialogsConnected=true,
    close messageboxes a, open messageboxes a, messageboxesConnected=true`,
    ALL_OF_PINS
  );
  assert.ok(app.connection('progress').isOpen());
});

// --- S10: other rig ----------------------------------------------------------

test('PINS: another rig', async (t) => {
  addPins('b');
  const app = await openWithPages(t, addPins('a'));
  switchTo('b');
  await app.wait(20 * SECOND);
  expect(
    app,
    `close events a, eventsConnected=false, close notifications a, reachable=false,
    mountConnected=false, close mount a, close tppa a, close progress a, close dialogs a,
    close messageboxes a, close nativeGuider a, dialogsConnected=false,
    messageboxesConnected=false,
    open mount b, open progress b, open events b, mountConnected=true, eventsConnected=true,
    open notifications b, reachable=true, open dialogs b, open nativeGuider b,
    dialogsConnected=true, open messageboxes b, messageboxesConnected=true, open tppa b`,
    ALL_OF_PINS.replaceAll(' a', ' b')
  );
});

test('from PINS to NINA and back', async (t) => {
  addNina('b');
  const app = await openWithPages(t, addPins('a'));
  switchTo('b');
  await app.wait(20 * SECOND);
  expect(
    app,
    `close events a, eventsConnected=false, close notifications a, reachable=false,
    mountConnected=false, close mount a, close tppa a, close progress a, close dialogs a,
    close messageboxes a, close nativeGuider a, dialogsConnected=false,
    messageboxesConnected=false,
    open events b, eventsConnected=true, reachable=true, dialogPolling=true, open tppa b,
    open mount b, mountConnected=true`,
    'events b, mount b, tppa b'
  );
  switchTo('a');
  await app.wait(20 * SECOND);
  expect(
    app,
    `close events b, eventsConnected=false, reachable=false, mountConnected=false, close mount b,
    close tppa b,
    open mount a, open progress a, open events a, mountConnected=true, eventsConnected=true,
    open notifications a, reachable=true, dialogPolling=false, open dialogs a,
    open nativeGuider a, dialogsConnected=true, open messageboxes a, messageboxesConnected=true,
    open tppa a`,
    ALL_OF_PINS
  );
});

test('another rig chosen in the setup assistant: the page below it stays and slews the new one', async (t) => {
  addNina('b');
  const app = await openWithPages(t, addNina('a'));
  stores.settings.resetSetupWizard();
  switchTo('b');
  await app.wait(20 * SECOND);
  expect(
    app,
    `close events a, eventsConnected=false, reachable=false, mountConnected=false, close mount a,
    close tppa a,
    open events b, eventsConnected=true, reachable=true, open mount b, open tppa b,
    mountConnected=true`,
    'events b, mount b, tppa b'
  );
});

test('another rig in the moment the event socket opens', async (t) => {
  addNina('b');
  const rig = addNina('a');
  rig.onAccepted = () => switchTo('b');
  const app = await openApp(t, rig);
  await app.wait(5 * SECOND);
  expect(
    app,
    `open events a, eventsConnected=true, eventsConnected=false, close events a,
    dialogPolling=true, open events b, eventsConnected=true, reachable=true`,
    'events b'
  );
});

test('another rig while the previous one still owes answers', async (t) => {
  const rig = addPins('a');
  addNina('b');
  const app = await openWithPages(t, rig);
  rig.hold('/v2/api/event-history');
  rig.hold('/v2/api/equipment/guider/info');
  app.connection('events').send({ Response: { Event: 'GUIDER-CONNECTED' } });
  await app.wait(2 * SECOND);
  assert.deepEqual(
    [...rig.held.values()].map((answers) => answers.length),
    [1, 1]
  );
  switchTo('b');
  await app.settle();
  rig.release('/v2/api/event-history');
  rig.release('/v2/api/equipment/guider/info');
  await app.wait(20 * SECOND);
  assert.equal(stores.api.isGuiderConnected, false);
  assert.equal(stores.api.guiderInfo.Connected, false);
  assert.equal(stores.api.isMountConnected, true);
  assert.deepEqual(app.openConnections(), ['events b', 'mount b', 'tppa b']);
});

// --- The way of the messages -------------------------------------------------

/** Lets every connection of the rig say something, as they were at the call of this function. */
function speakers(app) {
  const of = Object.fromEntries(
    ['events', 'notifications', 'progress', 'dialogs', 'messageboxes', 'mount'].map((topic) => [
      topic,
      app.connection(topic),
    ])
  );
  return async () => {
    of.events.send({ Response: { Event: 'IMAGE-SAVE', ImageStatistics: { Id: 1 } } });
    of.notifications.send('ReceiveNotification', { type: 1, title: 'N', message: 'Solved' });
    of.progress.send('ReceiveProgress', { source: 'Solver', state: 'create', status: 'solving' });
    of.dialogs.send('ReceiveDialog', { ContentType: 'Rotator', Title: 'R' });
    of.messageboxes.send('ReceiveMessageBox', { id: 'box', title: 'B' });
    of.mount.send({ Success: false, Error: 'refused' });
    await app.settle();
  };
}
const received = (app) => ({
  images: stores.api.imageHistoryInfo?.length ?? 0,
  toast: stores.toasts.newMessage ? stores.toasts.message : null,
  progress: Object.keys(stores.progress.progresses),
  dialogs: stores.dialogs.dialogs.map(({ ContentType }) => ContentType),
  messageboxes: stores.messageboxes.messageboxes.map(({ id }) => id),
  mountError: app.pageState().commandError,
});

test('every message reaches its store, answers go back; nothing of the previous rig does', async (t) => {
  const rig = addPins('a');
  addPins('b');
  const app = await openWithPages(t, rig);
  const speak = speakers(app);
  await speak();
  assert.deepEqual(received(app), {
    images: 1,
    toast: 'Solved',
    progress: ['Solver'],
    dialogs: ['Rotator'],
    messageboxes: ['box'],
    mountError: 'refused',
  });

  await stores.dialogs.clickButton('Cancel');
  await stores.messageboxes.respondToMessageBox('box', 'OK');
  assert.deepEqual(app.connection('dialogs').invocations, [
    { methodName: 'ClickDialogButton', args: ['Rotator', 'Cancel'] },
  ]);
  assert.deepEqual(app.connection('messageboxes').invocations, [
    { methodName: 'RespondToMessageBox', args: ['box', 'OK'] },
  ]);

  switchTo('b');
  await app.wait(20 * SECOND);
  const afterSwitch = received(app);
  assert.deepEqual([afterSwitch.images, afterSwitch.progress, afterSwitch.dialogs], [0, [], []]);
  // The app is connected to both kinds of a topic now, only the new ones may speak
  stores.toasts.newMessage = false;
  stores.messageboxes.messageboxes = [];
  const quiet = received(app);
  await speak();
  assert.deepEqual(received(app), quiet);
  await speakers(app)();
  assert.deepEqual(received(app).dialogs, ['Rotator']);
});

test('a new connection to the progress hub drops the entries from before', async (t) => {
  const app = await openWithPages(t, addPins('a'));
  await speakers(app)();
  assert.deepEqual(received(app).progress, ['Solver']);
  app.connection('progress').drop();
  await app.wait(5 * SECOND);
  assert.ok(app.connection('progress').isOpen());
  assert.deepEqual(received(app).progress, []);
});

test('TPPA messages reach the open page, not those of the previous rig', async (t) => {
  addNina('b');
  const app = await openApp(t, addNina('a'));
  await app.wait(5 * SECOND);
  await app.show(TppaPage);
  const ofRigA = app.connection('tppa');
  ofRigA.send({ Response: { Status: 'Paused' } });
  assert.deepEqual([stores.tppa.isRunning, stores.tppa.isPause], [true, true]);
  switchTo('b');
  await app.wait(20 * SECOND);
  ofRigA.send({ Response: { Status: 'late' } });
  assert.equal(stores.tppa.isRunning, false);
  app.connection('tppa').send({ Response: { Status: 'Solving' } });
  assert.deepEqual([stores.tppa.isRunning, stores.tppa.isPause], [true, false]);
});

test('live stacking listens on the event socket and does so again after a resume', async (t) => {
  const app = await openApp(t, addNina('a'));
  await app.wait(5 * SECOND);
  await app.show(LiveStackPage);
  const subscribed = ['IMAGE-SAVE', 'STACK-UPDATED', 'STACK-RGB-CREATED', 'STACK-RGB-REMOVED'].map(
    (eventType) => JSON.stringify({ action: 'subscribe', eventType })
  );
  assert.deepEqual(app.connection('events').sent, subscribed);
  await app.background();
  await app.foreground();
  await app.wait(5 * SECOND);
  assert.deepEqual(app.connection('events').sent, subscribed);
  assert.deepEqual(app.openConnections(), ['events a']);
});

// --- Manual slewing ----------------------------------------------------------

test('no reconnect and no resume repeats a slew command', async (t) => {
  const app = await openWithPages(t, addPins('a'));
  const NORTH = '{"direction":"north"}';
  const STOP = '{"direction":"stop"}';
  const first = app.connection('mount');
  app.pageState().sendCommand('north');
  await app.wait(SECOND);
  app.pageState().sendStop();
  assert.deepEqual(first.sent, [NORTH, NORTH, STOP]);

  app.pageState().sendCommand('north');
  first.drop();
  await app.wait(5 * SECOND);
  const second = app.connection('mount');
  assert.notEqual(second, first);
  await app.background();
  await app.wait(MINUTE);
  await app.foreground();
  await app.wait(5 * SECOND);
  assert.deepEqual([first.sent.slice(3), second.sent], [[NORTH], []]);
  assert.deepEqual(app.connection('mount').sent, []);
});

// --- v3 next to the old connections ------------------------------------------

test('the v3 connection goes along with the old ones', async (t) => {
  const rig = addPins('a');
  addPins('b');
  const app = await openWithPages(t, rig, { mode: 'compare' });
  const expectV3 = (happened) =>
    assert.deepEqual(
      app.takeLog().filter((entry) => /v3|events|reachable/.test(entry)),
      list(happened)
    );
  assert.ok(app.openConnections().includes('v3 a'));
  await app.background();
  await app.wait(MINUTE);
  expectV3(`close v3 a, close events a, eventsConnected=false`);
  await app.foreground();
  await app.wait(5 * SECOND);
  expectV3(`reachable=false, open events a, open v3 a, eventsConnected=true, reachable=true`);
  rig.state = 'silent';
  await app.wait(MINUTE);
  expectV3(`reachable=false, eventsConnected=false, close events a, close v3 a`);
  rig.state = 'up';
  await app.wait(20 * SECOND);
  expectV3(`open events a, open v3 a, eventsConnected=true, reachable=true`);
  // Not every resume follows a pause that was noticed
  await app.foreground();
  await app.wait(5 * SECOND);
  expectV3(`reachable=false, close events a, eventsConnected=false, close v3 a, open events a, open v3 a,
    eventsConnected=true, reachable=true`);
  switchTo('b');
  await app.wait(20 * SECOND);
  expectV3(
    `close v3 a, close events a, eventsConnected=false, reachable=false, open events b, open v3 b, eventsConnected=true, reachable=true`
  );
});
