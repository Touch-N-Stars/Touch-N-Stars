// Dialogs, messages and progress from the v3 contract in the running app: who delivers them when,
// and what a tap does. The real App.vue runs against simulated rigs, see realApp.js. How a dialog
// looks is tested in oldShapes.test.js, S numbers: docs/rebuild/TESTING.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { h } from 'vue';
import { addRig, fixture, loadComponent, openApp, stores } from './realApp.js';

const { default: apiService } = await import('@/services/apiService');
const { useFramingStore } = await import('@/store/framingStore');
const DialogModal = await loadComponent('@/components/app/DialogModal.vue');
const ProgressPanel = await loadComponent('@/components/status/infoProgress.vue');
const MessageBoxModal = await loadComponent('@/components/app/MessageBoxModal.vue');
const { closeDialogs } = await import('@/services/rig/rigConnections');
const { default: liveState } = await import('@/services/rig/liveState');
// As App.vue has them
const TwoWindows = {
  setup: () => ({ windows: [] }),
  render() {
    const collect = (vnode) => this.windows.push(vnode.component);
    return [DialogModal, MessageBoxModal].map((part) => h(part, { onVnodeMounted: collect }));
  },
};

const SECOND = 1000;
const MINUTE = 60 * SECOND;
// Three failed readings of the state, and a pass of the polling
const GIVEN_UP = 7 * SECOND;
// A tap on a dialog that was just answered or has just appeared is ignored for this long.
const TAPS_COUNT_AGAIN = 4 * SECOND;
const HUBS = ['dialogs', 'messageboxes', 'notifications', 'progress'];
const PLATFORMS = [
  ['NINA', false],
  ['PINS', true],
];

const dialogsOf = (rig) => fixture(`topics/dialogs.open.${rig.pins ? 'pins' : 'nina'}.json`);
const [, , , MESSAGE] = fixture('topics/messages.open.pins.json');
const PROGRESS = fixture('topics/progress.open.pins.json');
const FAILED = { error: { code: 'x.readFailed', message: 'gone' } };
const refusal = (code, status) => ({ status, data: fixture(`errors/${code}.json`) });
const message = (id, text = `text ${id}`) => ({ ...MESSAGE, id, type: 'success', text });

const oldHubs = (app) =>
  app.openConnections().filter((name) => HUBS.some((hub) => name.startsWith(hub)));
/** What brings dialogs, messages and progress at the moment */
const sources = (app) => [...oldHubs(app), ...(stores.dialogs.isPolling ? ['polling'] : [])];
const oldWay = (rig) => (rig.pins ? HUBS.map((hub) => `${hub} ${rig.host}`) : [`polling`]);
const shownIds = () => ({
  dialogs: stores.dialogs.dialogs.map(({ v3 }) => v3?.id ?? 'old'),
  boxes: stores.messageboxes.messageboxes.map(({ v3 }) => v3?.id ?? 'old'),
});
const allShown = () => Object.values(shownIds()).flat();
/** Records the toasts, as only the last one stays on screen. */
function watchToasts(t) {
  const shown = [];
  const { showToast } = stores.toasts;
  t.mock.method(stores.toasts, 'showToast', function (toast) {
    shown.push(toast.message);
    return showToast.call(this, toast);
  });
  return () => shown.splice(0);
}

/** The app in v3 mode, connected to a rig with what the fixtures have open. */
async function openV3(t, rig, { page = null, dialogs = dialogsOf(rig) } = {}) {
  rig.v3.topics.dialogs = dialogs;
  const app = await openApp(t, rig, { mode: 'v3' });
  await app.wait(5 * SECOND);
  if (page) await app.show(page);
  // Which dialogs were answered outlives the app, and the next test uses the same ids.
  t.after(() => app.wait(TAPS_COUNT_AGAIN));
  return app;
}
const switchTo = (host) => stores.settings.setActiveConnection(host, 5000, { allowReload: false });
/** The socket is gone and the state cannot be read: after GIVEN_UP v3 no longer delivers. */
function breakV3(rig, app) {
  rig.v3.fails = { state: 500 };
  rig.refuses = ['v3'];
  app.connection('v3').drop();
}
function repairV3(rig) {
  rig.v3.fails = {};
  rig.refuses = [];
}

// --- Who delivers ------------------------------------------------------------

for (const [name, pins] of PLATFORMS) {
  test(`${name}: v3 delivers from the start, nothing old is ever opened`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig);
    await app.wait(MINUTE);
    assert.deepEqual(sources(app), []);
    const opened = app.takeLog().filter((entry) => HUBS.some((hub) => entry.includes(` ${hub} `)));
    assert.deepEqual(opened, []);
    assert.ok(!rig.requests.includes('GET /api/dialogs/list'));

    const ids = dialogsOf(rig).map(({ id }) => id);
    // The message box has a window of its own on PINS
    assert.deepEqual(
      shownIds(),
      pins ? { dialogs: ids.slice(0, 3), boxes: ids.slice(3) } : { dialogs: ids, boxes: [] }
    );
    rig.v3.change('dialogs', []);
    await app.settle();
    assert.deepEqual(allShown(), []);
  });

  test(`${name}: the socket alone fails, the state is read instead`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig);
    rig.refuses = ['v3'];
    app.connection('v3').drop();
    await app.settle();
    assert.equal(allShown().length, 4);
    // No event arrives now
    rig.v3.topics.dialogs = rig.v3.topics.dialogs.slice(0, 1);
    await app.wait(3 * SECOND);
    assert.equal(allShown().length, 1);
    assert.deepEqual(sources(app), []);
  });

  test(`${name}: v3 fails, the old way takes over and hands back`, async (t) => {
    const rig = addRig('a', { pins });
    rig.oldDialogs = { Dialogs: [{ ContentType: 'Old', Title: 'O' }], Count: 1 };
    rig.onAccepted = (topic) => {
      if (topic === 'dialogs') app.connection(topic).send('ReceiveDialog', { contentType: 'Old' });
      if (topic === 'messageboxes') app.connection(topic).send('ReceiveMessageBox', { id: 'box' });
      if (topic === 'progress') {
        app.connection(topic).send('ReceiveProgress', { source: 'Old', state: 'create' });
      }
    };
    rig.v3.topics.progress = PROGRESS;
    const app = await openV3(t, rig);
    for (let round = 0; round < 2; round++) {
      breakV3(rig, app);
      await app.wait(GIVEN_UP);
      assert.deepEqual(sources(app), oldWay(rig));
      assert.deepEqual(shownIds(), { dialogs: ['old'], boxes: pins ? ['old'] : [] });
      if (pins) assert.deepEqual(Object.keys(stores.progress.progresses), ['Old']);

      repairV3(rig);
      while (allShown().includes('old')) await app.wait(250);
      assert.deepEqual(sources(app), [], 'never both, not even for a moment');
      await app.wait(20 * SECOND);
      assert.deepEqual(sources(app), []);
      assert.equal(allShown().length, 4);
      assert.ok(!allShown().includes('old'));
      if (pins) assert.equal(stores.progress.progresses.Old, undefined);
    }
  });

  test(`${name}: a plugin without v3 or without the topics keeps the old way`, async (t) => {
    const rig = addRig('a', { pins });
    const other = addRig('b', { pins });
    rig.v3.isThere = false;
    for (const topic of ['dialogs', 'messages', 'progress']) delete other.v3.topics[topic];
    const app = await openApp(t, rig, { mode: 'v3' });
    await app.wait(10 * SECOND);
    assert.deepEqual(sources(app), oldWay(rig));
    await app.background();
    await app.wait(MINUTE);
    await app.foreground();
    await app.wait(10 * SECOND);
    assert.deepEqual(sources(app), oldWay(rig));
    switchTo('b');
    await app.wait(20 * SECOND);
    assert.deepEqual(sources(app), oldWay(other));
  });

  test(`${name}: a plugin that cannot say whether it knows v3 is used the old way meanwhile`, async (t) => {
    const rig = addRig('a', { pins });
    rig.v3.fails = { info: 500 };
    const app = await openV3(t, rig);
    assert.deepEqual(sources(app), oldWay(rig));
    rig.v3.fails = {};
    await app.wait(20 * SECOND);
    assert.deepEqual(sources(app), []);
    assert.equal(allShown().length, 4);
  });

  test(`${name}: only the topic with an error moves to the old way`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig);
    rig.v3.change('dialogs', FAILED);
    await app.settle();
    assert.deepEqual(sources(app), pins ? ['dialogs a', 'messageboxes a'] : ['polling']);
    rig.v3.change('dialogs', dialogsOf(rig));
    await app.wait(2 * SECOND);
    assert.deepEqual(sources(app), []);
    assert.equal(allShown().length, 4);
  });

  test(`${name}: compare leaves everything with the old way, also when switched by hand`, async (t) => {
    const rig = addRig('a', { pins });
    rig.v3.topics.dialogs = dialogsOf(rig);
    rig.v3.topics.progress = PROGRESS;
    const app = await openApp(t, rig, { mode: 'compare' });
    await app.wait(5 * SECOND);
    assert.deepEqual(sources(app), oldWay(rig));
    assert.deepEqual([allShown(), Object.keys(stores.progress.progresses)], [[], []]);
    for (const [mode, expected] of [
      ['v3', []],
      ['compare', oldWay(rig)],
      ['v3', []],
      ['legacy', oldWay(rig)],
    ]) {
      stores.settings.rigConnectionMode = mode;
      await app.wait(5 * SECOND);
      assert.deepEqual(sources(app), expected, mode);
    }
  });

  test(`${name}: an answer of the old way that was under way does not bring back its dialogs`, async (t) => {
    const rig = addRig('a', { pins });
    rig.v3.fails = { state: 500 };
    const app = await openV3(t, rig, { dialogs: [] });
    rig.oldDialogs = { Dialogs: [{ ContentType: 'Old', Title: 'O' }], Count: 1 };
    rig.hold('/api/dialogs/list');
    await app.wait(3 * SECOND);
    rig.v3.fails = {};
    await app.wait(10 * SECOND);
    assert.deepEqual(sources(app), []);
    rig.release('/api/dialogs/list');
    await app.settle();
    assert.deepEqual(allShown(), []);
  });
}

for (const [name, pins] of PLATFORMS) {
  test(`${name}: single failures change nothing: not even the devices are polled`, async (t) => {
    const rig = addRig('a', { pins, events: [{ Event: 'MOUNT-CONNECTED', Time: '2026-12-25' }] });
    const app = await openV3(t, rig);
    app.takeLog();
    rig.requests.length = 0;
    const isMountPolled = () => rig.requests.includes('GET /v2/api/equipment/mount/info');
    await app.wait(10 * SECOND);
    assert.equal(isMountPolled(), false);
    breakV3(rig, app);
    await app.wait(500);
    for (let round = 0; round < 8; round++) {
      await app.wait(2 * SECOND);
      assert.deepEqual([sources(app), allShown().length], [[], 4], `round ${round}`);
      // Two fail, one works
      rig.v3.fails = round % 3 === 0 ? {} : { state: 500 };
    }
    const opened = app
      .takeLog()
      .filter((entry) => HUBS.some((hub) => entry.includes(`open ${hub} `)));
    assert.deepEqual(opened, []);
    assert.equal(isMountPolled(), false);
    assert.equal(stores.api.isMountConnected, true);
  });

  test(`${name}: v3 that cannot be read from the start keeps nobody waiting`, async (t) => {
    const rig = addRig('a', { pins });
    rig.v3.fails = { state: 500 };
    const app = await openApp(t, rig, { mode: 'v3' });
    await app.wait(3 * SECOND);
    assert.deepEqual(sources(app), oldWay(rig));
  });

  test(`${name}: a plugin that no longer knows v3 is left at once`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig);
    rig.v3.isThere = false;
    rig.refuses = ['v3'];
    app.connection('v3').drop();
    await app.wait(SECOND);
    assert.deepEqual(sources(app), oldWay(rig));
  });

  test(`${name}: a list that cannot be converted goes the old way, the rest stays live`, async (t) => {
    const rig = addRig('a', { pins });
    const broken = [{ ...dialogsOf(rig)[0], plateSolving: { solves: 5 } }];
    const app = await openV3(t, rig, { dialogs: broken });
    const complaints = () =>
      console.error.mock.calls.filter(({ arguments: [text] }) => /cannot be shown/.test(text))
        .length;
    const old = pins ? ['dialogs a', 'messageboxes a'] : ['polling'];
    assert.deepEqual([sources(app), complaints()], [old, 1]);
    // Read every 2 s, and still logged once
    app.takeLog();
    rig.refuses = ['v3'];
    app.connection('v3').drop();
    await app.wait(20 * SECOND);
    assert.deepEqual([sources(app), complaints()], [old, 1]);
    assert.ok(!app.takeLog().some((entry) => /(open|close) (dialogs|messageboxes)/.test(entry)));
    rig.refuses = [];
    await app.wait(20 * SECOND);
    rig.v3.change('progress', PROGRESS);
    await app.settle();
    assert.equal(Object.keys(stores.progress.progresses).length, 2);
    rig.v3.change('dialogs', dialogsOf(rig));
    await app.wait(SECOND);
    assert.deepEqual([sources(app), allShown().length], [[], 4]);
    // Broken again is worth another line
    rig.v3.change('dialogs', broken);
    await app.wait(SECOND);
    assert.deepEqual([sources(app), complaints()], [old, 2]);
  });

  test(`${name}: nothing new is not written again`, async (t) => {
    const rig = addRig('a', { pins });
    rig.v3.topics.progress = PROGRESS;
    const app = await openV3(t, rig);
    const written = () => [
      stores.dialogs.dialogs,
      stores.messageboxes.messageboxes,
      stores.progress.progresses,
    ];
    const before = written();
    await app.wait(10 * SECOND);
    written().forEach((list, index) => assert.equal(list, before[index]));
    // PINS can be taken for NINA at first, which shows message boxes elsewhere.
    stores.api.isPINS = !pins;
    liveState.publish();
    assert.equal(stores.messageboxes.messageboxes.length, pins ? 0 : 1);
    stores.api.isPINS = pins;
    // Somebody else has emptied them
    stores.dialogs.dialogs = [];
    stores.progress.progresses = {};
    await app.wait(3 * SECOND);
    assert.deepEqual([allShown().length, Object.keys(stores.progress.progresses).length], [4, 2]);
  });

  test(`${name}: dialogs nobody asks for any more are not opened again`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig);
    await closeDialogs();
    breakV3(rig, app);
    await app.wait(20 * SECOND);
    assert.deepEqual(sources(app), pins ? ['notifications a', 'progress a'] : []);
  });
}

test('PINS: a hub whose opening still hung when v3 came back opens with the next loss', async (t) => {
  const rig = addRig('a', { pins: true });
  const app = await openV3(t, rig);
  rig.ignores = ['dialogs', 'progress'];
  rig.stopDelay = 30 * SECOND;
  breakV3(rig, app);
  await app.wait(GIVEN_UP);
  repairV3(rig);
  while (sources(app).length) await app.wait(250);
  rig.ignores = [];
  breakV3(rig, app);
  await app.wait(GIVEN_UP);
  assert.ok(!sources(app).includes('dialogs a'), 'the old start still hangs');
  await app.wait(30 * SECOND);
  assert.deepEqual(sources(app), oldWay(rig));
});

test('PINS: a hub that connects again by itself is left alone', async (t) => {
  const rig = addRig('a', { pins: true });
  rig.v3.isThere = false;
  const app = await openV3(t, rig);
  app.takeLog();
  // Each time it is back after a second, at another moment between two passes of the polling
  for (let round = 0; round < 8; round++) {
    app.connection('dialogs').drop();
    app.connection('progress').drop();
    await app.wait(1250);
  }
  await app.wait(5 * SECOND);
  assert.deepEqual(sources(app), oldWay(rig));
  assert.ok(!app.takeLog().some((entry) => /open (dialogs|progress)/.test(entry)));
});

test('PINS: without v3 a hub that was closed on purpose stays closed', async (t) => {
  for (const mode of ['legacy', 'compare']) {
    const app = await openApp(t, addRig('a', { pins: true }), { mode });
    await app.wait(5 * SECOND);
    stores.dialogs.disconnectDialogSignalR();
    await app.wait(10 * SECOND);
    assert.ok(!sources(app).includes('dialogs a'), mode);
    await app.close();
    t.mock.timers.reset();
  }
});

test('PINS: v3 takes over while the dialog hub still opens, the next hub stays closed', async (t) => {
  const rig = addRig('a', { pins: true });
  const app = await openV3(t, rig);
  rig.ignores = ['dialogs'];
  breakV3(rig, app);
  await app.wait(GIVEN_UP);
  assert.ok(sources(app).includes('dialogs a'));
  repairV3(rig);
  await app.wait(20 * SECOND);
  assert.deepEqual(sources(app), []);
  assert.ok(!app.takeLog().includes('open messageboxes a'));
});

// --- S1, S3, S5, S9, S10 with an open dialog ---------------------------------

for (const [name, pins] of PLATFORMS) {
  test(`${name}: an open dialog survives closing the app, the background and a restart of the plugin`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig);
    await app.close();
    await app.open();
    await app.wait(5 * SECOND);
    assert.equal(allShown().length, 4);

    await app.background();
    await app.wait(MINUTE);
    assert.deepEqual(sources(app), []);
    assert.equal(allShown().length, 4, 'nothing has said that it is gone');
    rig.v3.topics.dialogs = rig.v3.topics.dialogs.slice(1);
    await app.foreground();
    await app.wait(5 * SECOND);
    assert.equal(allShown().length, 3);

    const [dialog] = dialogsOf(rig);
    rig.v3.restart({ dialogs: [{ ...dialog, id: 'new-1' }] });
    app.connection('v3').drop();
    await app.wait(5 * SECOND);
    assert.deepEqual(allShown(), ['new-1']);
    assert.deepEqual(sources(app), []);
  });

  test(`${name}: another rig shows its own dialogs only`, async (t) => {
    const rig = addRig('a', { pins });
    const other = addRig('b', { pins: !pins });
    other.v3.topics.dialogs = [{ ...dialogsOf(other)[0], id: 'of-b' }];
    const app = await openV3(t, rig);
    switchTo('b');
    assert.deepEqual(allShown(), []);
    await app.wait(20 * SECOND);
    assert.deepEqual(allShown(), ['of-b']);
    rig.v3.change('dialogs', dialogsOf(rig));
    await app.settle();
    assert.deepEqual(allShown(), ['of-b']);
    assert.deepEqual(sources(app), []);

    rig.v3.isThere = false;
    rig.hold('/api/v3/info');
    switchTo('a');
    await app.wait(4 * SECOND);
    assert.deepEqual([allShown(), sources(app)], [[], []], 'nothing of b, and not known yet');
    rig.release('/api/v3/info');
    await app.wait(20 * SECOND);
    assert.deepEqual([allShown(), sources(app)], [[], oldWay(rig)]);
  });

  test(`${name}: no network for two minutes`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig);
    rig.state = 'silent';
    await app.wait(2 * MINUTE);
    assert.deepEqual(allShown(), []);
    rig.state = 'up';
    await app.wait(20 * SECOND);
    assert.equal(allShown().length, 4);
    assert.deepEqual(sources(app), []);
  });
}

// --- Answers -----------------------------------------------------------------

const pathOf = (dialog, command) => `/api/v3/dialogs/${dialog.id}/${command}`;
const sent = (rig) =>
  rig.v3.commands.splice(0).map(({ path, body: { requestId, ...body } }) => {
    assert.match(requestId, /^[0-9a-f]{32}$/);
    return [path, body];
  });

for (const [name, pins] of PLATFORMS) {
  test(`${name}: a tap answers the dialog and the button the user sees`, async (t) => {
    const rig = addRig('a', { pins });
    const [, flip, , fixtureBox] = dialogsOf(rig);
    const buttons = fixtureBox.buttons.map((button, index) => ({ ...button, id: `b${index}` }));
    const box = { ...fixtureBox, buttons };
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [box, flip] });
    const { visibleCommands, handleButtonClick } = app.pageState();
    assert.deepEqual(
      visibleCommands.map(({ displayText }) => displayText),
      ['Cancel']
    );
    await handleButtonClick(visibleCommands[0]);
    assert.deepEqual(sent(rig), [[pathOf(flip, 'answer'), { button: flip.buttons[0].id }]]);
    // Only the list says that it is closed
    assert.equal(allShown().length, 2);

    // The older one is next, NINA shows its message boxes here as well
    rig.v3.change('dialogs', [box]);
    await app.wait(SECOND);
    if (pins) await app.show(MessageBoxModal);
    const page = app.pageState();
    if (pins) await page.handleButtonClick(page.messageBoxButtons[1].result);
    else await page.handleButtonClick(page.visibleCommands[1]);
    assert.deepEqual(sent(rig), [[pathOf(box, 'answer'), { button: box.buttons[1].id }]]);
    assert.equal(allShown().length, 1);
    // Nothing went the old way
    assert.ok(!rig.requests.some((request) => request.includes('click-button')));
  });

  test(`${name}: the X closes, but never presses a button of a choice`, async (t) => {
    const rig = addRig('a', { pins });
    const [, flip, rotator, box] = dialogsOf(rig);
    const type = (dialog, changes) => ({ ...dialog, ...changes });
    const unknown = type(flip, { type: 'Some.Plugin.VM', meridianFlip: undefined, id: 'u' });
    const tppa = type(unknown, { type: 'NINA.Plugins.PolarAlignment.TPAPAVM' });
    const two = [...flip.buttons, { id: '2', text: 'Go', isDefault: false, isCancel: false }];
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [] });
    for (const [dialog, expected] of [
      [flip, [[pathOf(flip, 'close'), {}]]],
      [rotator, [[pathOf(rotator, 'close'), {}]]],
      [tppa, [[pathOf(tppa, 'close'), {}]]],
      // As today: a dialog with a single button is left through it
      [unknown, [[pathOf(unknown, 'answer'), { button: flip.buttons[0].id }]]],
      [type(unknown, { buttons: two }), [[pathOf(unknown, 'close'), {}]]],
      [type(unknown, { buttons: [] }), [[pathOf(unknown, 'close'), {}]]],
      [type(unknown, { buttons: two, canClose: false }), []],
      [type(flip, { buttons: [], canClose: false }), []],
      [type(flip, { canClose: false }), [[pathOf(flip, 'answer'), { button: flip.buttons[0].id }]]],
      ...(pins
        ? []
        : [
            [box, []],
            [type(box, { buttons: [two[1]] }), [[pathOf(box, 'answer'), { button: '2' }]]],
          ]),
    ]) {
      rig.v3.change('dialogs', [dialog]);
      await app.wait(TAPS_COUNT_AGAIN);
      await app.pageState().handleClose();
      assert.deepEqual(sent(rig), expected, JSON.stringify(dialog));
    }
  });

  test(`${name}: a second tap answers neither the same dialog again nor the next one`, async (t) => {
    const rig = addRig('a', { pins });
    const [, flip, rotator] = dialogsOf(rig);
    const button = { id: 'x', text: 'Go', isDefault: false, isCancel: false };
    const next = { ...rotator, buttons: [button] };
    const first = { ...flip, buttons: [button] };
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [next, first] });
    const press = () => app.pageState().handleButtonClick(app.pageState().visibleCommands[0]);
    const both = () => Promise.all([press(), app.pageState().handleClose()]);
    await press();
    assert.equal(app.pageState().isLocked, true);
    await both();
    assert.deepEqual(sent(rig), [[pathOf(first, 'answer'), { button: 'x' }]]);

    rig.v3.change('dialogs', [next]);
    await app.wait(250);
    assert.equal(app.pageState().isLocked, false);
    await both();
    assert.deepEqual(sent(rig), []);
    await app.wait(500);
    await press();
    assert.deepEqual(sent(rig), [[pathOf(next, 'answer'), { button: 'x' }]]);

    // A button that only does something: the dialog stays and can be used again
    await app.wait(2 * SECOND);
    assert.equal(app.pageState().isLocked, true);
    await app.wait(2 * SECOND);
    assert.equal(app.pageState().isLocked, false);

    // A failure can be tried again at once
    rig.v3.onCommand = () => refusal('dialogs.notResponding', 500);
    await press();
    assert.equal(app.pageState().isLocked, false);
    await press();
    assert.equal(sent(rig).length, 2);
  });

  test(`${name}: the X of a running centering only minimizes, its button stops it every time`, async (t) => {
    const rig = addRig('a', { pins });
    const solves = [{ time: '2026-12-25T21:30:00Z', success: true, distance: 500 }];
    const solving = { ...dialogsOf(rig)[0], plateSolving: { solves } };
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [solving] });
    const stop = t.mock.method(apiService, 'slewStop', async () => ({ Success: true }));
    // Nothing to switch back on afterwards
    stores.api.mountInfo = { Connected: true, Slewing: false };
    await app.pageState().handleClose();
    assert.equal(app.pageState().isMinimized, true);
    assert.deepEqual([sent(rig), stop.mock.callCount()], [[], 0]);
    app.pageState().toggleMinimize();

    // What CenteringDialog.vue calls. A failure can be tried again at once.
    rig.v3.onCommand = () => refusal('dialogs.notResponding', 500);
    for (let taps = 1; taps < 3; taps++) {
      await stores.dialogs.closePlateSolvingDialog();
      assert.deepEqual(sent(rig), [[pathOf(solving, 'close'), {}]]);
      assert.equal(stop.mock.callCount(), taps);
    }
  });

  test(`${name}: the X is there only if it does something`, async (t) => {
    const rig = addRig('a', { pins });
    const [solving, flip, , box] = dialogsOf(rig);
    const [button] = flip.buttons;
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [] });
    const autofocus = { ...flip, type: 'NINA.WPF.Base.ViewModel.AutoFocus.AutoFocusVM' };
    for (const [dialog, expected] of [
      [{ ...flip, canClose: true, buttons: [] }, true],
      [{ ...flip, canClose: false, buttons: [button] }, true],
      [{ ...flip, canClose: false, buttons: [] }, false],
      [{ ...flip, canClose: false, buttons: [button, button] }, false],
      [{ ...solving, canClose: false, buttons: [] }, true],
      [{ ...autofocus, canClose: false, buttons: [] }, true],
      ...(pins ? [] : [[box, false]]),
    ]) {
      rig.v3.change('dialogs', [dialog]);
      await app.settle();
      assert.equal(app.pageState().canLeave, expected, JSON.stringify(dialog));
    }
  });

  test(`${name}: canceling the centering ends what it belongs to`, async (t) => {
    const rig = addRig('a', { pins });
    const [solving] = dialogsOf(rig);
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [solving] });
    const stop = t.mock.method(apiService, 'slewStop', async () => ({ Success: true }));
    const framing = useFramingStore();
    const count = () => stop.mock.callCount();
    t.after(() => (stores.sequence.sequenceRunning = false));

    // A solve of a sequence: only the window goes
    stores.sequence.sequenceRunning = true;
    stores.api.mountInfo = { Connected: true, Slewing: false };
    await stores.dialogs.closePlateSolvingDialog();
    assert.deepEqual([sent(rig), count()], [[[pathOf(solving, 'close'), {}]], 0]);

    // The mount slews. The stop does not wait for an answer about the window.
    stores.sequence.sequenceRunning = true;
    stores.api.mountInfo = { Connected: true, Slewing: true };
    rig.v3.onCommand = () => null;
    const closing = stores.dialogs.closePlateSolvingDialog();
    await app.settle();
    assert.equal(count(), 1);
    await app.wait(MINUTE);
    await closing;
    sent(rig);

    // The app's own slew and center
    rig.v3.onCommand = () => refusal('dialogs.beingAnswered', 409);
    stores.sequence.sequenceRunning = false;
    framing.isSlewingAndCentering = true;
    await stores.dialogs.closePlateSolvingDialog();
    assert.deepEqual([sent(rig), count()], [[[pathOf(solving, 'close'), {}]], 2]);
    assert.equal(framing.isSlewingAndCentering, false);
  });

  test(`${name}: once the centering is over the X closes the window and stops nothing`, async (t) => {
    const rig = addRig('a', { pins });
    const [solving] = dialogsOf(rig);
    const solves = [{ time: '2026-12-25T21:30:00Z', success: true, distance: 15 }];
    const centered = { ...solving, plateSolving: { solves } };
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [centered] });
    const stop = t.mock.method(apiService, 'slewStop', async () => ({ Success: true }));
    assert.equal(app.pageState().centering.phase, 'done');
    await app.pageState().handleClose();
    assert.deepEqual([sent(rig), stop.mock.callCount()], [[[pathOf(solving, 'close'), {}]], 0]);
  });

  test(`${name}: stopping the slew dismisses the plate solving window the user saw`, async (t) => {
    const rig = addRig('a', { pins });
    const [solving] = dialogsOf(rig);
    const other = { ...solving, id: 'other' };
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [other, solving] });
    // Like CenteringDialog.vue
    const seen = stores.dialogs.shownPlateSolvingDialog();
    rig.v3.change('dialogs', [other, solving, { ...solving, id: 'next' }]);
    await app.settle();
    await stores.dialogs.dismissPlateSolvingDialog(seen);
    assert.deepEqual(sent(rig), [[pathOf(solving, 'close'), {}]]);
  });

  test(`${name}: canceling the autofocus stops it before the window, a finished one is only closed`, async (t) => {
    const rig = addRig('a', { pins });
    const autofocus = {
      ...dialogsOf(rig)[2],
      type: 'NINA.WPF.Base.ViewModel.AutoFocus.AutoFocusVM',
      manualRotator: undefined,
    };
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [autofocus] });
    const stop = t.mock.method(apiService, 'focuserAfAction', async () => {
      assert.deepEqual(rig.v3.commands, []);
      return { Success: true };
    });
    await app.pageState().handleClose();
    assert.equal(app.pageState().isMinimized, true);
    assert.deepEqual([sent(rig), stop.mock.callCount()], [[], 0]);

    await stores.dialogs.closeAutoFocusDialog();
    assert.deepEqual(stop.mock.calls[0].arguments, ['stopp']);
    assert.deepEqual(sent(rig), [[pathOf(autofocus, 'close'), {}]]);

    app.pageState().autofocusPhase = 'done';
    await app.pageState().handleClose();
    assert.equal(stop.mock.callCount(), 1);
    assert.deepEqual(sent(rig), [[pathOf(autofocus, 'close'), {}]]);
  });

  test(`${name}: without an answer the same command is repeated, everything else is not`, async (t) => {
    const rig = addRig('a', { pins });
    addRig('b', { pins });
    const [, flip] = dialogsOf(rig);
    const toasts = watchToasts(t);
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [flip] });
    const errors = t.mock.method(console, 'error', () => {}).mock;
    const logged = () =>
      errors.calls.filter(({ arguments: [text] }) => /^\[Rig\] dialog/.test(text)).length;
    const tap = async () => {
      errors.resetCalls();
      const page = app.pageState();
      const answered = page.handleButtonClick(page.visibleCommands[0]);
      await app.wait(MINUTE);
      await answered;
      const ids = rig.v3.commands.splice(0).map(({ body }) => body.requestId);
      return { times: ids.length, ids: new Set(ids).size, logged: logged() };
    };
    let answers = [];
    rig.v3.onCommand = () => (answers.length ? answers.shift() : { status: 200, data: {} });

    answers = [null];
    assert.deepEqual(await tap(), { times: 2, ids: 1, logged: 0 });
    answers = Array(9).fill(null);
    assert.deepEqual(await tap(), { times: 3, ids: 1, logged: 1 });
    // Somebody else was faster: nothing to tell
    answers = [refusal('dialogs.notOpen', 404)];
    assert.deepEqual(await tap(), { times: 1, ids: 1, logged: 0 });
    for (const [code, status] of [
      ['dialogs.noSuchButton', 409],
      ['dialogs.beingAnswered', 409],
      ['dialogs.notResponding', 500],
      ['server.unexpected', 500],
    ]) {
      answers = [refusal(code, status)];
      assert.deepEqual(await tap(), { times: 1, ids: 1, logged: 1 }, code);
    }
    // The user hears of the five failures, and of nothing else
    assert.deepEqual(toasts(), Array(5).fill('Operation failed'));

    const page = app.pageState();
    // Another rig while the repetition waits
    answers = Array(9).fill(null);
    errors.resetCalls();
    page.handleButtonClick(page.visibleCommands[0]);
    await app.settle();
    switchTo('b');
    await app.wait(20 * SECOND);
    assert.equal(rig.v3.commands.length, 1);
    assert.equal(logged(), 0);
    assert.deepEqual(toasts(), []);
  });

  test(`${name}: every dialog gets the page and the labels it has today`, async (t) => {
    const rig = addRig('a', { pins });
    const app = await openV3(t, rig, { page: DialogModal });
    const pages = ['isPlateSolvingDialog', 'isSignalRMeridianFlipDialog', 'isManualRotatorDialog'];
    const labels = pins ? [['Cancel'], ['Cancel'], ['ok']] : [[], ['Cancel'], []];
    for (const [index, dialog] of dialogsOf(rig).slice(0, 3).entries()) {
      rig.v3.change('dialogs', [dialog]);
      await app.settle();
      const page = app.pageState();
      assert.equal(page.showDialog, true);
      assert.deepEqual(
        pages.filter((name) => page[name]),
        [pages[index]]
      );
      assert.deepEqual(
        page.visibleCommands.map(({ displayText }) => displayText),
        labels[index]
      );
    }
  });

  test(`${name}: a minimized dialog stays minimized`, async (t) => {
    const rig = addRig('a', { pins });
    const [, flip] = dialogsOf(rig);
    const app = await openV3(t, rig, { page: DialogModal, dialogs: [flip] });
    app.pageState().toggleMinimize();
    assert.equal(app.pageState().isMinimized, true);
    rig.v3.change('dialogs', [{ ...flip, text: 'Flipping' }]);
    await app.settle();
    assert.equal(app.pageState().isMinimized, true);
    breakV3(rig, app);
    await app.wait(GIVEN_UP);
    repairV3(rig);
    await app.background();
    await app.wait(MINUTE);
    await app.foreground();
    await app.wait(20 * SECOND);
    assert.deepEqual(
      [app.pageState().currentDialog.v3.text, app.pageState().isMinimized],
      ['Flipping', true]
    );
  });
}

test('PINS: a box that closes does not pass the second tap on to what is below', async (t) => {
  const rig = addRig('a', { pins: true });
  const [, flip, , box] = dialogsOf(rig);
  const app = await openV3(t, rig, { page: TwoWindows, dialogs: [flip, box] });
  const [dialogs, boxes] = app.pageState().windows.map(({ setupState }) => setupState);
  const pressBox = () => boxes.handleButtonClick(boxes.messageBoxButtons[0].result);
  const pressDialog = () => dialogs.handleButtonClick(dialogs.visibleCommands[0]);
  await Promise.all([pressBox(), pressBox()]);
  assert.equal(boxes.isAnswered, true);
  assert.deepEqual(sent(rig), [[pathOf(box, 'answer'), { button: box.buttons[0].id }]]);
  rig.v3.change('dialogs', [flip]);
  await app.settle();
  await pressDialog();
  assert.deepEqual(sent(rig), []);
  await app.wait(SECOND);
  await pressDialog();
  assert.equal(sent(rig).length, 1);

  // Two boxes in a row
  rig.v3.change('dialogs', [flip, box, { ...box, id: 'second' }]);
  await app.wait(SECOND);
  await pressBox();
  rig.v3.change('dialogs', [flip, box]);
  await app.settle();
  await pressBox();
  assert.deepEqual(
    sent(rig).map(([path]) => path),
    [pathOf({ id: 'second' }, 'answer')]
  );
});

// --- Messages ----------------------------------------------------------------

test('a message pops up once, old ones never', async (t) => {
  const toasts = watchToasts(t);
  const rig = addRig('a', { pins: true });
  const list = [message(1), message(2)];
  rig.v3.topics.messages = [...list];
  const app = await openV3(t, rig, { dialogs: [] });
  await app.wait(MINUTE);
  assert.deepEqual(toasts(), []);
  const add = (...texts) => {
    for (const text of texts) list.push(message(list.length + 1, text));
    rig.v3.change('messages', [...list]);
  };
  add('new');
  await app.wait(10 * SECOND);
  assert.deepEqual(toasts(), ['new']);
  assert.deepEqual(
    [stores.toasts.type, stores.toasts.title, stores.toasts.autoClose],
    ['success', MESSAGE.title ?? '', true]
  );

  // During an outage of the socket, during the background and a long one: the newest three
  app.connection('v3').drop();
  add('missed');
  await app.wait(5 * SECOND);
  assert.deepEqual(toasts(), ['missed']);
  await app.background();
  add('1', '2', '3', '4');
  await app.wait(MINUTE);
  assert.deepEqual(toasts(), []);
  await app.foreground();
  await app.wait(10 * SECOND);
  assert.deepEqual(toasts(), ['2', '3', '4']);
  assert.equal(stores.toasts.newMessage, true, 'the end of the first poll pass leaves it alone');

  // The network was gone and with it everything the app knew
  rig.state = 'silent';
  add('5');
  await app.wait(2 * MINUTE);
  rig.state = 'up';
  await app.wait(20 * SECOND);
  assert.deepEqual(toasts(), ['5']);

  // A new session starts at 1 again; what its first state contains counts as seen
  rig.v3.restart({ messages: [message(1, 'started')] });
  app.connection('v3').drop();
  await app.wait(5 * SECOND);
  assert.deepEqual(toasts(), []);
  rig.v3.change('messages', [message(1, 'started'), message(2, 'after')]);
  await app.wait(5 * SECOND);
  assert.deepEqual(toasts(), ['after']);
});

test('a session whose messages could not be read at first, or were not known yet', async (t) => {
  const toasts = watchToasts(t);
  const rig = addRig('a', { pins: true });
  rig.v3.topics.messages = FAILED;
  const app = await openV3(t, rig, { dialogs: [] });
  // Nobody knows how old they are
  rig.v3.change('messages', [message(1), message(2)]);
  await app.wait(3 * SECOND);
  assert.deepEqual(toasts(), []);
  rig.v3.change('messages', [message(1), message(2), message(3)]);
  await app.wait(3 * SECOND);
  assert.deepEqual(toasts(), ['text 3']);

  rig.v3.restart({ messages: undefined });
  app.connection('v3').drop();
  await app.wait(5 * SECOND);
  rig.v3.change('messages', [message(1, 'right after the start')]);
  await app.wait(3 * SECOND);
  assert.deepEqual(toasts(), ['right after the start']);
});

test('a message that comes while the app connects again stays on screen', async (t) => {
  const rig = addRig('a', { pins: true });
  rig.v3.topics.messages = [message(1)];
  const app = await openV3(t, rig, { dialogs: [] });
  await app.background();
  // Long enough for the event history to be due again
  await app.wait(20 * SECOND);
  rig.v3.change('messages', [message(1), message(2)]);
  // The pass of the polling that finds the rig again takes a while
  rig.hold('/api/v3/application/events');
  await app.foreground();
  await app.wait(SECOND);
  assert.equal(stores.api.closeErrorModal, false);
  rig.release('/api/v3/application/events');
  await app.wait(4 * SECOND);
  assert.deepEqual([stores.toasts.newMessage, stores.toasts.message], [true, 'text 2']);
});

test('what the hub has shown while v3 was away does not pop up again, what it missed does', async (t) => {
  const toasts = watchToasts(t);
  const rig = addRig('a', { pins: true });
  rig.v3.topics.messages = [message(1)];
  const app = await openV3(t, rig, { dialogs: [] });
  breakV3(rig, app);
  await app.wait(GIVEN_UP);
  const time = '2026-12-25T21:33:00.5004321Z';
  app.connection('notifications').send('ReceiveNotification', {
    type: 1,
    message: 'by the hub',
    timestamp: time,
    lifetime: '00:00:05',
  });
  await app.settle();
  assert.deepEqual(toasts(), ['by the hub']);
  rig.v3.topics.messages = [message(1), { ...message(2, 'by the hub'), time }, message(3, 'later')];
  repairV3(rig);
  await app.wait(20 * SECOND);
  assert.deepEqual(toasts(), ['later']);
});

test('the filters and the duration of the notifications stay as they are', async (t) => {
  const toasts = watchToasts(t);
  const rig = addRig('a', { pins: true });
  const app = await openV3(t, rig, { dialogs: [] });
  const show = async (changes) => {
    const id = rig.v3.seq + 1;
    rig.v3.change('messages', [{ ...message(id), ...changes }]);
    await app.settle();
  };
  await show({ type: 'error', text: 'Not a 10u mount. 10u utilities disabled.' });
  assert.deepEqual(toasts(), []);
  for (const [type, displaySeconds, expected] of [
    ['information', 7, ['info', true, 7000]],
    ['success', 3, ['success', true, 3000]],
    ['warning', 10, ['warning', true, 5000]],
    ['error', 86400, ['error', false, 86400000]],
  ]) {
    await show({ type, displaySeconds });
    const { type: shown, autoClose, autoCloseDelay } = stores.toasts;
    assert.deepEqual([shown, autoClose, autoCloseDelay], expected);
  }
});

// --- Progress ----------------------------------------------------------------

test('progress: v3 replaces the entries, they keep their places', async (t) => {
  const rig = addRig('a', { pins: true });
  rig.v3.topics.progress = [PROGRESS[1]];
  const app = await openV3(t, rig, { dialogs: [] });
  const shown = () => Object.keys(stores.progress.progresses);
  assert.deepEqual(shown(), ['Meridian Flip']);
  rig.v3.change('progress', PROGRESS);
  await app.settle();
  assert.deepEqual(shown(), ['Meridian Flip', 'Imaging']);
  await app.show(ProgressPanel);
  await app.wait(SECOND);
  const lines = app.pageState().activities.flatMap((activity) => activity.lines);
  assert.deepEqual(
    lines.map(({ text, percent }) => [text, percent && Math.round(percent)]),
    [
      ['Stopping autoguider', null],
      ['Exposing', 4],
      ['Light', 15],
    ]
  );
  rig.v3.change('progress', [PROGRESS[0]]);
  await app.settle();
  assert.deepEqual(shown(), ['Imaging']);
  rig.v3.change('progress', FAILED);
  await app.settle();
  assert.deepEqual([shown(), sources(app)], [[], ['progress a']]);
});

test('only the window that was minimized stays small, also after the rig was lost', async (t) => {
  const rig = addRig('a');
  const [first] = dialogsOf(rig);
  const app = await openV3(t, rig, { page: DialogModal, dialogs: [first] });
  const page = app.pageState();
  page.toggleMinimize();
  assert.equal(page.isMinimized, true);
  breakV3(rig, app);
  await app.wait(GIVEN_UP);
  repairV3(rig);
  await app.wait(MINUTE);
  assert.deepEqual(shownIds().dialogs, [first.id]);
  assert.equal(page.isMinimized, true);
  // The next one of the same type, right after it
  rig.v3.change('dialogs', [{ ...first, id: 'next' }]);
  await app.settle();
  assert.equal(page.isMinimized, false);
});

test('the old way: a window that is gone does not minimize the next one of its type', async (t) => {
  const rig = addRig('a');
  const dialog = { ContentType: 'Old', Title: 'O' };
  const app = await openApp(t, rig, { mode: 'legacy' });
  await app.wait(5 * SECOND);
  await app.show(DialogModal);
  const page = app.pageState();
  const change = async (dialogs) => {
    rig.oldDialogs = { Dialogs: dialogs, Count: dialogs.length };
    await app.wait(3 * SECOND);
  };
  await change([dialog]);
  page.toggleMinimize();
  await change([dialog]);
  assert.equal(page.isMinimized, true);
  await change([]);
  await change([dialog]);
  assert.equal(page.isMinimized, false);
});
