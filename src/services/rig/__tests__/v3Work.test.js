// What the rig is working on - sequence, autofocus, flats, saved images - from the v3 contract in the
// running app: the stores get what the polling fills otherwise, and the polling of exactly that stops.
// The real App.vue runs against simulated rigs, see realApp.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, fixture, openApp, stores } from './realApp.js';

const { timeSync } = await import('@/utils/timeSync');
const { default: liveState } = await import('@/services/rig/liveState');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const GIVEN_UP = 7 * SECOND;
const PLATFORMS = [
  ['NINA', false],
  ['PINS', true],
];
const FAILED = { error: { code: 'x.readFailed', message: 'gone' } };
const SEQUENCE = fixture('topics/sequence.running.json');
const FOCUSING = fixture('topics/autofocus.running.json');
const FLATS = fixture('topics/flats.running.json');
const SAVED = fixture('events/images.saved.json').data;
const FOCUSER = [{ Event: 'FOCUSER-CONNECTED', Time: '2026-12-25T20:00:00Z' }];

const ok = (Response) => ({ Success: true, StatusCode: 200, Response });
const path = {
  json: 'GET /v2/api/sequence/json',
  tree: 'GET /api/sequence/current',
  status: 'GET /api/sequence/status',
  autofocus: 'GET /api/autofocus/info',
  flats: 'GET /api/flats/status',
  images: 'GET /api/v3/images',
  oldImages: 'GET /v2/api/image-history',
};

/** The sequence of the fixture, as the content the app asks for */
const content = () => [
  { Id: 'id_1', Name: 'Global', GlobalTriggers: [{ Id: 'id_2', Name: 'Flip', Status: 'CREATED' }] },
  {
    Id: 'id_6',
    Name: 'Targets',
    Status: 'CREATED',
    Items: [
      { Id: 'id_8', Name: 'Wait', Status: 'CREATED', RemainingTime: '01:00:00' },
      {
        Id: 'id_10',
        Name: 'NGC 7000',
        Status: 'CREATED',
        Items: [
          { Id: 'id_15', Name: 'Take Exposure', Status: 'CREATED' },
          { Id: 'id_16', Name: 'Dither', Status: 'FINISHED' },
        ],
        Conditions: [{ Id: 'id_14', Name: 'Loop', Status: 'CREATED', CompletedIterations: 0 }],
      },
    ],
  },
];
/** An image as the ninaAPI lists it, with the time zone of the rig */
const listed = (number, more = {}) => ({
  Date: `2026-12-25T22:${String(10 + number)}:16+01:00`,
  Filename: `${number}.fits`,
  ImageType: 'LIGHT',
  Filter: 'Ha',
  TargetName: 'M31',
  HFR: 2,
  ...more,
});
/** The same image as v3 reports it, a little earlier */
const saved = (number, more = {}) => ({
  ...SAVED,
  number,
  Date: `2026-12-25T21:${String(10 + number)}:15.5Z`,
  Filename: `${number}.fits`,
  TargetName: 'M31',
  ...more,
});

function addBusyRig(host = 'a', { pins = false, topics = {} } = {}) {
  const rig = addRig(host, { pins, events: FOCUSER });
  Object.assign(rig.v3.topics, topics);
  // What the ninaAPI has in its list, v3 has the same
  rig.images = [];
  rig.answers = {
    '/v2/api/sequence/json': () => ok(content()),
    '/api/sequence/current': () => content(),
    '/api/sequence/status': () => ({ Revision: 'old', Items: [{ Id: 'id_10', Status: 'FAILED' }] }),
    '/api/autofocus/info': () => ({ Success: true, autofocus_running: false, newAfGraph: false }),
    '/api/flats/status': () => ok(fixture('topics/flats.idle.json')),
    '/v2/api/image-history': () => ok(rig.images),
    '/api/v3/images': () => ({
      images: rig.images.map(({ Filename }) => saved(parseInt(Filename))),
    }),
  };
  /** How often it was asked since the last call */
  let seen = 0;
  rig.asked = () => {
    const requests = rig.requests.slice(seen);
    seen = rig.requests.length;
    return Object.fromEntries(
      Object.entries(path).map(([name, key]) => [name, requests.filter((r) => r === key).length])
    );
  };
  let revision = 0;
  /** NINA saves an image, `lost` keeps it from the app. */
  rig.save = (number, { lost = false } = {}) => {
    rig.images = [...rig.images, listed(number, pins ? { Id: `i${number}` } : {})];
    const topic = { count: number, last: saved(number), revision };
    if (lost) {
      rig.v3.topics.images = topic;
      return;
    }
    rig.v3.change('images', topic);
    rig.v3.seq += 1;
    rig.v3.send({ topic: 'images', type: 'saved', data: saved(number) });
  };
  /** Somebody deletes an image. */
  rig.remove = (number, { lost = false } = {}) => {
    rig.images = rig.images.filter(({ Filename }) => Filename !== `${number}.fits`);
    const topic = { ...rig.v3.topics.images, revision: ++revision };
    if (lost) rig.v3.topics.images = topic;
    else rig.v3.change('images', topic);
  };
  return rig;
}
async function openV3(t, rig) {
  const app = await openApp(t, rig, { mode: 'v3' });
  await app.wait(5 * SECOND);
  return app;
}
function breakV3(rig, app) {
  rig.v3.fails = { state: 500 };
  rig.refuses = ['v3'];
  app.connection('v3').drop();
}
function loseSocket(rig, app) {
  rig.refuses = ['v3'];
  app.connection('v3').drop();
}
function repairV3(rig) {
  rig.v3.fails = {};
  rig.refuses = [];
}
const names = () => stores.api.imageHistoryInfo.map(({ Filename }) => parseInt(Filename));
const node = (id) => stores.tree._nodesById().get(id);
// While v3 stands, the content comes from the plugin, else from the ninaAPI.
const isPolled = ({ status, autofocus, flats, json, tree }) => ({
  sequence: status > 0 || json + tree > 1,
  autofocus: autofocus > 0,
  flats: flats > 0,
});
const ALL_POLLED = { sequence: true, autofocus: true, flats: true };
const NONE_POLLED = { sequence: false, autofocus: false, flats: false };

// --- Who delivers ------------------------------------------------------------

for (const [name, pins] of PLATFORMS) {
  test(`${name}: v3 delivers all four, nothing of it is polled`, async (t) => {
    const rig = addBusyRig('a', {
      pins,
      topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS },
    });
    const app = await openV3(t, rig);
    await stores.tree.startPolling();
    t.after(() => stores.tree.stopPolling());
    await app.wait(3 * SECOND);
    rig.asked();
    await app.wait(MINUTE);
    const asked = rig.asked();
    assert.deepEqual(asked, {
      json: 0,
      tree: 0,
      status: 0,
      autofocus: 0,
      flats: 0,
      images: 0,
      oldImages: 0,
    });

    const { sequence, api, autofocus, flats } = stores;
    assert.equal(sequence.sequenceRunning, true);
    assert.equal(sequence.sequenceIsLoaded, true);
    assert.equal(sequence.targetName, 'NGC 7000');
    assert.equal(sequence.runningTargetIndex, 1);
    assert.equal(sequence.targetCount, 2);
    assert.deepEqual(sequence.runningItems, ['Take Exposure']);
    assert.equal(sequence.sequenceInfo.length, 2);
    assert.equal(api.focuserAfInfo.autofocus_running, true);
    assert.equal(autofocus.isRunning, true);
    assert.deepEqual(autofocus.points[1], { Position: 12150, HFR: 5.2047 });
    assert.equal(flats.status.State, 'Running');
    assert.equal(flats.serverWorkflow, true);
    assert.equal(flats.currentFilterName, 'Ha');
  });
}

for (const mode of ['legacy', 'compare']) {
  test(`${mode}: everything is polled as before, v3 writes nothing`, async (t) => {
    const rig = addBusyRig('a', {
      topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS },
    });
    rig.images = [listed(1)];
    const app = await openApp(t, rig, { mode });
    await stores.tree.startPolling();
    t.after(() => stores.tree.stopPolling());
    await app.wait(5 * SECOND);
    rig.asked();
    await app.wait(30 * SECOND);
    const { images, oldImages, ...polled } = rig.asked();
    // The bounds of the intervals: 5 s, 2 s, 2 s and 5 s while idle
    assert.equal(polled.json, 6);
    assert.ok(polled.status >= 14 && polled.autofocus >= 14 && polled.flats >= 5);
    assert.deepEqual([images, oldImages], [0, 0]);
    assert.equal(stores.sequence.sequenceRunning, false);
    assert.equal(stores.api.focuserAfInfo.autofocus_running, false);
    assert.equal(stores.autofocus.isRunning, false);
    assert.equal(stores.flats.status.State, 'Idle');
    assert.equal(node('id_10').Status, 'FAILED');
    rig.v3.change('images', { count: 2, last: saved(2) });
    rig.v3.send({ topic: 'images', type: 'saved', data: saved(2) });
    app
      .connection('events')
      .send({ Response: { Event: 'IMAGE-SAVE', ImageStatistics: listed(3) } });
    await app.settle();
    assert.deepEqual(names(), [1, 3]);
  });
}

test('a dead socket: the state read instead goes on delivering, nothing is polled', async (t) => {
  const rig = addBusyRig('a', {
    topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS },
  });
  const app = await openV3(t, rig);
  loseSocket(rig, app);
  await app.settle();
  rig.asked();
  Object.assign(rig.v3.topics, {
    sequence: { ...SEQUENCE, running: false },
    autofocus: fixture('topics/autofocus.succeeded.json'),
    flats: fixture('topics/flats.finished.json'),
  });
  await app.wait(MINUTE);
  assert.deepEqual(isPolled(rig.asked()), NONE_POLLED);
  assert.equal(stores.sequence.sequenceRunning, false);
  assert.equal(stores.api.focuserAfInfo.newAfGraph, true);
  assert.equal(stores.flats.status.State, 'Finished');
});

test('v3 fails: the old way takes over for all of it and hands back', async (t) => {
  const rig = addBusyRig('a', {
    topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS },
  });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  rig.images = [listed(1), listed(2)];
  for (let round = 0; round < 2; round++) {
    breakV3(rig, app);
    await app.wait(GIVEN_UP);
    rig.asked();
    await app.wait(15 * SECOND);
    assert.deepEqual(isPolled(rig.asked()), ALL_POLLED);
    assert.equal(stores.sequence.sequenceRunning, false);
    assert.equal(stores.api.focuserAfInfo.autofocus_running, false);
    assert.equal(stores.flats.status.State, 'Idle');
    // Read again by the old way, which also adds the new ones from here on
    assert.deepEqual(names(), [1, 2]);

    repairV3(rig);
    await app.wait(MINUTE);
    rig.asked();
    await app.wait(15 * SECOND);
    assert.deepEqual(isPolled(rig.asked()), NONE_POLLED);
    assert.equal(stores.sequence.sequenceRunning, true);
    assert.equal(stores.api.focuserAfInfo.autofocus_running, true);
    assert.equal(stores.flats.status.State, 'Running');
    assert.deepEqual(names(), [1, 2]);
  }
});

for (const topic of ['sequence', 'autofocus', 'flats', 'images']) {
  test(`only ${topic} fails: only this one is polled`, async (t) => {
    const rig = addBusyRig('a', {
      topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS, [topic]: FAILED },
    });
    rig.images = [listed(1)];
    const app = await openV3(t, rig);
    rig.asked();
    await app.wait(15 * SECOND);
    const expected = topic in NONE_POLLED ? { ...NONE_POLLED, [topic]: true } : NONE_POLLED;
    assert.deepEqual(isPolled(rig.asked()), expected);
    assert.deepEqual(names(), [1]);
  });
}

test('content that cannot be shown counts as a failed topic', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const app = await openV3(t, rig);
  rig.v3.change('sequence', { ...SEQUENCE, runningItems: [null] });
  await app.wait(5 * SECOND);
  assert.equal(liveState.sourceOf('sequence'), 'old');
  assert.equal(liveState.sourceOf('flats'), 'v3');
  const { json, tree } = rig.asked();
  assert.deepEqual([json, tree > 0], [0, true]);
});

/** Requests of the old way are under way when v3 delivers again. */
async function openWithHeld(t, rig, paths) {
  const app = await openV3(t, rig);
  const { sequence, flats } = rig.v3.topics;
  rig.v3.change('sequence', FAILED);
  rig.v3.change('flats', FAILED);
  paths.forEach((held) => rig.hold(held));
  await app.wait(10 * SECOND);
  paths.forEach((held) => assert.ok(rig.held.get(held).length > 0, held));
  rig.v3.change('sequence', sequence);
  rig.v3.change('flats', flats);
  await app.settle();
  return app;
}

test('old answers that arrive after v3 took over are dropped', async (t) => {
  const rig = addBusyRig('a', {
    topics: { sequence: SEQUENCE, flats: FLATS, autofocus: FOCUSING },
  });
  rig.answers['/api/sequence/current'] = () => [];
  const paths = ['/api/sequence/current', '/api/flats/status'];
  const app = await openWithHeld(t, rig, paths);
  paths.forEach((held) => rig.release(held));
  // No time passes: the next pass of the polling would repair it.
  await app.settle();
  assert.equal(stores.sequence.sequenceRunning, true);
  assert.equal(stores.sequence.sequenceIsLoaded, true);
  assert.equal(stores.sequence.targetName, 'NGC 7000');
  assert.equal(stores.flats.status.State, 'Running');
});

test('v3 takes over between the two requests of the old way', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const running = content().map((area) => ({
    ...area,
    Items: area.Items?.map((item) => ({ ...item, Status: 'RUNNING' })),
  }));
  rig.answers['/api/sequence/current'] = () => running;
  const app = await openWithHeld(t, rig, ['/api/sequence/status']);
  assert.deepEqual(stores.sequence.runningItems, ['Take Exposure']);
  rig.release('/api/sequence/status');
  await app.settle();
  assert.equal(stores.sequence.targetName, 'NGC 7000');
  assert.equal(stores.sequence.targetCount, 2);
  assert.deepEqual(stores.sequence.runningItems, ['Take Exposure']);
});

test('the list of images the old way asked for arrives after that of v3', async (t) => {
  const rig = addBusyRig('a');
  const list = '/api/v3/images';
  rig.images = [listed(1)];
  rig.v3.topics.images = { count: 1, last: saved(1) };
  const app = await openV3(t, rig);
  breakV3(rig, app);
  rig.hold(list);
  await app.wait(GIVEN_UP);
  assert.ok(rig.held.get(list).length >= 1);
  repairV3(rig);
  rig.save(2, { lost: true });
  await app.wait(40 * SECOND);
  // The first one was given up meanwhile, and v3 asks as long as there is no answer.
  assert.ok(rig.held.get(list).length >= 2);
  rig.held.get(list).reverse();
  rig.release(list);
  await app.settle();
  assert.deepEqual(names(), [1, 2]);
});

test('v3 comes back after the old way has seen a start: the state is right at once', async (t) => {
  const stopped = { ...SEQUENCE, running: false };
  const rig = addBusyRig('a', { topics: { sequence: stopped } });
  const running = [{ Name: 'Targets', Items: [{ Name: 'Wait', Status: 'RUNNING' }] }];
  rig.answers['/api/sequence/current'] = () => running;
  const app = await openV3(t, rig);
  rig.v3.change('sequence', FAILED);
  await app.wait(6 * SECOND);
  assert.equal(stores.sequence.sequenceRunning, true);
  rig.v3.change('sequence', stopped);
  await app.settle();
  assert.equal(stores.sequence.sequenceRunning, false);
});

// --- Background, reopening, restart, other rig -------------------------------

test('closed and opened again during all three: everything is there again', async (t) => {
  const rig = addBusyRig('a', {
    topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS },
  });
  const app = await openV3(t, rig);
  await app.close();
  ['sequence', 'tree', 'autofocus', 'flats'].forEach((name) => stores[name].$reset());
  stores.api.clearAllStates();
  rig.save(1, { lost: true });
  await app.open();
  await app.wait(5 * SECOND);
  assert.equal(stores.sequence.sequenceRunning, true);
  assert.equal(stores.sequence.targetName, 'NGC 7000');
  assert.equal(stores.autofocus.points.length, 3);
  assert.equal(stores.flats.status.State, 'Running');
  assert.deepEqual(names(), [1]);
});

test('all of it ended while the app was in the background', async (t) => {
  const rig = addBusyRig('a', {
    topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS },
  });
  const app = await openV3(t, rig);
  rig.save(1);
  await app.settle();
  await app.background();
  await app.wait(5 * MINUTE);
  Object.assign(rig.v3.topics, {
    sequence: { ...SEQUENCE, running: false, runningItems: [], target: undefined },
    autofocus: fixture('topics/autofocus.succeeded.json'),
    flats: fixture('topics/flats.finished.json'),
  });
  rig.v3.seq += 5;
  rig.save(2, { lost: true });
  rig.save(3, { lost: true });
  await app.foreground();
  await app.wait(5 * SECOND);
  assert.equal(stores.sequence.sequenceRunning, false);
  assert.deepEqual(stores.sequence.runningItems, []);
  assert.equal(stores.autofocus.isFinished, true);
  assert.equal(stores.api.focuserAfInfo.newAfGraph, true);
  assert.equal(stores.flats.status.State, 'Finished');
  assert.equal(stores.flats.filterResults[0] !== undefined, true);
  assert.deepEqual(names(), [1, 2, 3]);
});

test('the plugin restarts: nothing old stays, the content is loaded again', async (t) => {
  const rig = addBusyRig('a', {
    topics: { sequence: SEQUENCE, autofocus: FOCUSING, flats: FLATS },
  });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  rig.save(1);
  await app.settle();
  rig.asked();
  // The same revision, but the ids are new. And the ninaAPI starts its list anew, too.
  rig.images = [];
  rig.v3.restart({
    autofocus: { running: false },
    flats: fixture('topics/flats.idle.json'),
    images: { count: 0 },
    sequence: { ...SEQUENCE, running: false, runningItems: [] },
  });
  app.connection('v3').drop();
  await app.wait(10 * SECOND);
  const asked = rig.asked();
  // Once for the page and once for the editor
  assert.equal(asked.tree, 2);
  assert.equal(asked.json, 0);
  assert.equal(asked.status, 0);
  assert.deepEqual(names(), []);
  assert.equal(stores.sequence.sequenceRunning, false);
  assert.equal(stores.autofocus.isRunning, false);
  assert.deepEqual(stores.autofocus.points, []);
  // A run that vanished is no failure.
  assert.equal(stores.api.focuserAfInfo.afError, false);
  assert.equal(stores.flats.status.State, 'Idle');
});

test('another rig is chosen during the requests: nothing of the first one arrives', async (t) => {
  const first = addBusyRig('a', { topics: { sequence: SEQUENCE, flats: FLATS } });
  const second = addBusyRig('b');
  first.images = [listed(7)];
  second.images = [listed(1)];
  second.answers['/api/sequence/current'] = () => [];
  const held = ['/api/v3/images', '/api/sequence/current'];
  held.forEach((name) => first.hold(name));
  const app = await openV3(t, first);
  stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.settle();
  stores.settings.setActiveConnection('b', 5000, { allowReload: false });
  await app.wait(10 * SECOND);
  held.forEach((name) => first.release(name));
  await app.wait(10 * SECOND);
  assert.equal(stores.sequence.sequenceRunning, false);
  assert.deepEqual(stores.sequence.sequenceInfo, []);
  assert.equal(stores.flats.status.State, 'Idle');
  assert.deepEqual(names(), [1]);
  assert.equal(stores.tree.data.length, 0);
});

// --- Sequence ----------------------------------------------------------------

test('the tree gets status and values from v3 and is loaded only when its structure changes', async (t) => {
  const rig = addBusyRig('a');
  const app = await openV3(t, rig);
  const remainingUntil = new Date(Date.now() + 2 * MINUTE).toISOString();
  const start = { ...SEQUENCE, values: { ...SEQUENCE.values, id_8: { remainingUntil } } };
  rig.v3.change('sequence', start);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.settle();
  assert.equal(node('id_10').Status, 'RUNNING');
  // Missing in the topic: has not run (any more)
  assert.equal(node('id_16').Status, 'CREATED');
  assert.equal(node('id_14').CompletedIterations, 3);
  assert.match(node('id_8').RemainingTime, /^00:01:\d\d$|^00:02:00$/);
  await app.wait(MINUTE);
  assert.match(node('id_8').RemainingTime, /^00:00:\d\d$|^00:01:00$/);

  rig.asked();
  const before = node('id_10');
  rig.v3.change('sequence', { ...start, status: { id_15: 'FINISHED' }, values: {} });
  await app.settle();
  assert.equal(node('id_10'), before);
  assert.equal(node('id_15').Status, 'FINISHED');
  assert.equal(node('id_8').RemainingTime, null);
  assert.equal(rig.asked().tree, 0);
  rig.v3.change('sequence', { ...start, revision: 'next' });
  await app.wait(6 * SECOND);
  const { tree, json, status } = rig.asked();
  // Once for the page and once for the editor
  assert.deepEqual({ tree, json, status }, { tree: 2, json: 0, status: 0 });
});

test('after an own edit the old topic does not bring the old tree back', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.settle();
  rig.answers['/api/sequence/status'] = () => ({ Revision: 'edited', Items: [] });
  rig.asked();
  await stores.tree.refresh();
  assert.equal(stores.tree.revision, 'edited');
  // An event from before the edit
  rig.v3.change('sequence', { ...SEQUENCE, targetCount: 3 });
  await app.settle();
  rig.v3.change('sequence', { ...SEQUENCE, revision: 'edited' });
  await app.wait(10 * SECOND);
  // By the refresh and for the page, but not once more for the editor
  assert.equal(rig.asked().tree, 2);
  assert.equal(stores.tree.revision, 'edited');
});

test('no content is asked for while NINA has no sequence', async (t) => {
  const rig = addBusyRig('a');
  rig.answers['/api/sequence/current'] = () => null;
  const app = await openV3(t, rig);
  rig.asked();
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.wait(10 * SECOND);
  assert.equal(rig.asked().tree, 0);
});

test('a slow tree is asked for once, however many events come', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  rig.asked();
  rig.hold('/api/sequence/current');
  for (const targetCount of [3, 4, 5]) {
    rig.v3.change('sequence', { ...SEQUENCE, revision: 'next', targetCount });
    await app.wait(SECOND);
  }
  assert.equal(rig.asked().tree, 1);
  rig.release('/api/sequence/current');
  await app.settle();
  assert.equal(node('id_10').Status, 'RUNNING');
});

test('without its content the ids mean nothing', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: { ...SEQUENCE, status: {} } } });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.settle();
  rig.answers['/api/sequence/current'] = () => null;
  rig.v3.change('sequence', { ...SEQUENCE, revision: 'next' });
  await app.wait(3 * SECOND);
  assert.equal(node('id_10').Status, 'CREATED');
});

test('an own reading during that of v3 counts', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: { ...SEQUENCE, status: {} } } });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.settle();
  rig.hold('/api/sequence/current');
  rig.v3.change('sequence', { ...SEQUENCE, revision: 'next' });
  await app.settle();
  const reading = stores.tree.loadCurrent();
  await app.settle();
  rig.release('/api/sequence/current');
  await reading;
  await app.settle();
  assert.equal(node('id_10').Status, 'CREATED');
});

test('a new session gives the ids to others: what is folded stays folded', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.settle();
  stores.tree.setFolded('id_10', true);
  assert.equal(stores.tree.isFolded('id_6'), false);
  const swapped = JSON.parse(
    JSON.stringify(content()).replace(/id_(10|6)"/g, (id) => (id === 'id_6"' ? 'id_10"' : 'id_6"'))
  );
  rig.answers['/api/sequence/current'] = () => swapped;
  rig.v3.restart();
  app.connection('v3').drop();
  await app.wait(5 * SECOND);
  assert.equal(node('id_6').Name, 'NGC 7000');
  assert.equal(stores.tree.isFolded('id_6'), true);
  assert.equal(stores.tree.isFolded('id_10'), false);
});

test('the time left needs the clock of the rig', async (t) => {
  const forgetClock = () => Object.assign(timeSync, { lastSyncTime: 0, serverTimeOffset: 0 });
  t.after(forgetClock);
  const AHEAD = 60 * MINUTE;
  const rig = addBusyRig('a');
  rig.answers['/api/v3/application'] = () => ({
    startedAt: '2026-12-25T20:00:00Z',
    time: new Date(Date.now() + AHEAD).toISOString(),
  });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.wait(4 * SECOND);
  forgetClock();
  rig.hold('/api/v3/application');
  const remainingUntil = new Date(Date.now() + AHEAD + 5 * MINUTE).toISOString();
  rig.v3.change('sequence', { ...SEQUENCE, values: { id_8: { remainingUntil } } });
  await app.wait(2 * SECOND);
  // What the content says
  assert.equal(node('id_8').RemainingTime, '01:00:00');
  assert.equal(node('id_10').Status, 'RUNNING');
  rig.release('/api/v3/application');
  await app.wait(3 * SECOND);
  assert.match(node('id_8').RemainingTime, /^00:0[45]:\d\d$/);
});

test('after a reset the old topic does not bring the old status back', async (t) => {
  const done = { ...SEQUENCE, running: false, status: { id_10: 'FINISHED' } };
  const rig = addBusyRig('a', { topics: { sequence: done } });
  const app = await openV3(t, rig);
  await stores.tree.startPolling();
  t.after(() => stores.tree.stopPolling());
  await app.wait(3 * SECOND);
  assert.equal(node('id_10').Status, 'FINISHED');
  // As repeatPlan() and confirmReset() do it
  await stores.tree.loadCurrent();
  assert.equal(node('id_10').Status, 'CREATED');
  rig.v3.change('sequence', { ...done, targetCount: 3 });
  await app.wait(2 * SECOND);
  assert.equal(node('id_10').Status, 'CREATED');
  rig.v3.change('sequence', { ...done, status: { id_10: 'SKIPPED' } });
  await app.wait(3 * SECOND);
  assert.equal(node('id_10').Status, 'SKIPPED');
});

test('content that arrives after the rig was changed is dropped', async (t) => {
  const first = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const second = addBusyRig('b');
  second.answers['/api/sequence/current'] = () => [];
  const app = await openV3(t, first);
  await app.wait(6 * SECOND);
  first.hold('/api/sequence/current');
  stores.sequence.getSequenceInfo();
  await app.settle();
  stores.settings.setActiveConnection('b', 5000, { allowReload: false });
  await app.wait(10 * SECOND);
  assert.deepEqual(stores.sequence.sequenceInfo, []);
  first.release('/api/sequence/current');
  await app.settle();
  assert.deepEqual(stores.sequence.sequenceInfo, []);
});

test('after a command of the app the content is read again', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const app = await openV3(t, rig);
  await app.wait(6 * SECOND);
  rig.answers['/api/sequence/current'] = () => content().slice(1);
  await stores.sequence.getSequenceInfo();
  assert.equal(stores.sequence.sequenceInfo.length, 1);
});

test('no sequence at all, then one is loaded and runs', async (t) => {
  const rig = addBusyRig('a');
  const app = await openV3(t, rig);
  assert.equal(stores.sequence.sequenceIsLoaded, false);
  assert.deepEqual(stores.sequence.sequenceInfo, []);
  rig.asked();
  await app.wait(20 * SECOND);
  const { json, tree } = rig.asked();
  assert.deepEqual([json, tree], [0, 0]);
  rig.v3.change('sequence', { ...SEQUENCE, running: false });
  await app.wait(6 * SECOND);
  assert.equal(stores.sequence.sequenceIsLoaded, true);
  assert.equal(stores.sequence.sequenceInfo.length, 2);
  rig.v3.change('sequence', SEQUENCE);
  await app.settle();
  assert.equal(stores.sequence.sequenceRunning, true);
});

test('only a start v3 has shown locks the controls', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: { ...SEQUENCE, running: false } } });
  const app = await openV3(t, rig);
  stores.sequence.autoLockControlsOnStart = true;
  // The button: v3 still says that nothing runs.
  stores.sequence.setSequenceRunning(true);
  await app.wait(3 * SECOND);
  assert.equal(stores.sequence.sequenceRunning, true);
  assert.equal(stores.sequence.sequenceControlsLocked, false);
  // It never started
  await app.wait(5 * SECOND);
  assert.equal(stores.sequence.sequenceRunning, false);
  rig.v3.change('sequence', SEQUENCE);
  await app.settle();
  assert.equal(stores.sequence.sequenceControlsLocked, true);
});

test('stopping: the button is right as soon as it has ended, the stop is sent once', async (t) => {
  const rig = addBusyRig('a', { topics: { sequence: SEQUENCE } });
  const job = { id: 'b1f0c2d4e6a8-7', type: 'sequence.stop' };
  rig.v3.onCommand = () => ({ status: 202, data: { jobId: job.id } });
  const app = await openV3(t, rig);
  stores.sequence.stopSequence();
  await app.settle();
  rig.v3.change('jobs', [{ ...job, state: 'running' }]);
  await app.wait(2 * SECOND);
  // It says so when the last step has ended
  assert.equal(stores.sequence.sequenceRunning, true);
  rig.v3.change('jobs', [{ ...job, state: 'succeeded' }]);
  await app.settle();
  assert.equal(stores.sequence.sequenceRunning, false);
  rig.v3.change('sequence', { ...SEQUENCE, running: false });
  await app.wait(10 * SECOND);
  assert.equal(stores.sequence.sequenceRunning, false);
  assert.equal(rig.requests.filter((r) => r.endsWith('/sequence/stop')).length, 1);
});

// --- Autofocus ---------------------------------------------------------------

for (const [end, newAfGraph, afError] of [
  ['succeeded', true, false],
  ['failed', false, true],
  ['canceled', false, true],
]) {
  test(`an autofocus started by the sequence: ${end}`, async (t) => {
    const rig = addBusyRig('a');
    const app = await openV3(t, rig);
    stores.api.afCancelled = true;
    rig.v3.change('autofocus', FOCUSING);
    await app.settle();
    assert.equal(stores.api.focuserAfInfo.autofocus_running, true);
    assert.equal(stores.api.afCancelled, false);
    assert.equal(stores.autofocus.lastStartTime, '2026-12-25T21:30:00Z');
    assert.equal(stores.autofocus.lastFinishTime, null);
    // The user cancels: the run is still going for a moment
    stores.api.afCancelled = true;
    rig.v3.change('autofocus', { ...FOCUSING });
    await app.settle();
    assert.equal(stores.api.afCancelled, true);

    const topic = fixture(`topics/autofocus.${end}.json`);
    rig.v3.change('autofocus', topic);
    await app.settle();
    const { autofocus_running, ...info } = stores.api.focuserAfInfo;
    assert.equal(autofocus_running, false);
    assert.equal(info.newAfGraph, newAfGraph);
    assert.equal(info.afError, afError);
    if (end === 'failed') assert.equal(info.afErrorText, topic.lastRun.message);
    assert.equal(stores.autofocus.isRunning, false);
    assert.equal(stores.autofocus.isFinished, end === 'succeeded');
    assert.equal(stores.autofocus.points.length, topic.lastRun.points.length);
    assert.equal(stores.autofocus.lastFinishTime, topic.lastRun.endedAt);
  });
}

test('the error of the last run is not shown while the next one is going', async (t) => {
  const { lastRun } = fixture('topics/autofocus.failed.json');
  const rig = addBusyRig('a', { topics: { autofocus: { ...FOCUSING, lastRun } } });
  await openV3(t, rig);
  const { autofocus_running, afError, afErrorText } = stores.api.focuserAfInfo;
  assert.deepEqual([autofocus_running, afError, afErrorText], [true, false, '']);
});

test('the last HFR is that of the point measured last, not of the lowest position', async (t) => {
  const rig = addBusyRig('a', { topics: { autofocus: FOCUSING } });
  const app = await openV3(t, rig);
  for (const position of [12050, 12250]) {
    const points = [...rig.v3.topics.autofocus.run.points, { position, value: position / 1000 }];
    points.sort((a, b) => a.position - b.position);
    rig.v3.change('autofocus', { ...FOCUSING, run: { ...FOCUSING.run, points } });
    await app.wait(SECOND);
    assert.deepEqual(stores.autofocus.points[0], { Position: position, HFR: position / 1000 });
  }
});

test('an app opened during an autofocus orders the points once it knows the focuser', async (t) => {
  const positions = [12050, 12100, 12150, 12200];
  const points = positions.map((position) => ({ position, value: position / 1000 }));
  const topic = { ...FOCUSING, run: { ...FOCUSING.run, points } };
  const rig = addBusyRig('a');
  const app = await openV3(t, rig);
  stores.api.focuserInfo = { Connected: false };
  rig.v3.change('autofocus', topic);
  await app.settle();
  stores.api.focuserInfo = { Connected: true, Position: 12200 };
  liveState.publish();
  assert.equal(stores.autofocus.points[0].Position, 12200);
  // From here on the order stays, wherever the focuser goes
  stores.api.focuserInfo = { Connected: true, Position: 12050 };
  liveState.publish();
  assert.equal(stores.autofocus.points[0].Position, 12200);
});

test('the event history does not touch the autofocus while v3 delivers it', async (t) => {
  const rig = addBusyRig('a', { topics: { autofocus: FOCUSING } });
  const app = await openV3(t, rig);
  const { points } = stores.autofocus;
  const count = () => rig.requests.filter((r) => r.endsWith('/application/events')).length;
  const before = count();
  await app.wait(MINUTE);
  assert.ok(count() > before);
  assert.equal(stores.autofocus.points, points);
});

// --- Flats -------------------------------------------------------------------

test('a flat run waits for the cover: asked once, and again when the answer was lost', async (t) => {
  const rig = addBusyRig('a');
  const app = await openV3(t, rig);
  const asked = [];
  t.mock.method(stores.toasts, 'showConfirmation', async (title) => {
    asked.push(title);
    return true;
  });
  const { default: apiService } = await import('@/services/apiService');
  let fails = true;
  t.mock.method(apiService, 'flatRunConfirmCover', async () => {
    if (fails) throw new Error('no answer');
    return { Success: true };
  });
  rig.v3.change('flats', { ...FLATS, WaitingForCover: true });
  await app.settle();
  assert.equal(asked.length, 1);
  await app.wait(2 * SECOND);
  assert.equal(asked.length, 2);
  fails = false;
  await app.wait(10 * SECOND);
  assert.equal(asked.length, 3);
});

/** v3 is there before the first pass of the polling ends, which takes every toast away. */
async function openWithSlowPass(t, rig) {
  const histories = ['/v2/api/event-history', '/api/v3/application/events'];
  histories.forEach((name) => rig.hold(name));
  const app = await openApp(t, rig, { mode: 'v3' });
  await app.wait(2 * SECOND);
  assert.equal(liveState.sourceOf('flats'), 'v3');
  assert.equal(stores.api.closeErrorModal, false);
  histories.forEach((name) => rig.release(name));
  await app.wait(4 * SECOND);
}

test('a flat run that ended while the app was closed: the result stays on screen', async (t) => {
  const rig = addBusyRig('a', { topics: { flats: fixture('topics/flats.finished.json') } });
  // It was seen running before
  stores.settings.openFlatRunIds = [fixture('topics/flats.finished.json').RunId];
  await openWithSlowPass(t, rig);
  assert.equal(stores.flats.lastRun !== null, true);
  assert.equal(stores.toasts.newMessage, true);
});

test('the cover question of a run found at the start stays open', async (t) => {
  const rig = addBusyRig('a', { topics: { flats: { ...FLATS, WaitingForCover: true } } });
  stores.flats.resetServerRun(); // forgets which runs were asked about
  await openWithSlowPass(t, rig);
  assert.deepEqual([stores.toasts.isConfirmation, stores.toasts.newMessage], [true, true]);
});

test('starting flats waits for the run v3 shows instead of asking', async (t) => {
  const rig = addBusyRig('a');
  const app = await openV3(t, rig);
  const { default: apiService } = await import('@/services/apiService');
  let starts = 0;
  t.mock.method(apiService, 'flatMultiMode', async () => {
    starts++;
    return { Success: true };
  });
  rig.asked();
  let result = null;
  stores.flats
    .startServerRun({ mode: 'AutoExposure', filters: [{ filterId: 1, count: 20 }] })
    .then((value) => (result = value));
  await app.settle();
  assert.equal(result, null);
  rig.v3.change('flats', FLATS);
  await app.settle();
  assert.equal(result, true);
  assert.equal(stores.flats.serverRunId, FLATS.RunId);
  assert.equal(starts, 1);
  assert.equal(rig.asked().flats, 0);
});

// --- Images ------------------------------------------------------------------

const entry = (number) => stores.api.imageHistoryInfo.find(({ number: n }) => n === number);
const deleted = () =>
  stores.api.imageHistoryInfo.filter(({ IsDeleted }) => IsDeleted).map(({ number }) => number);

for (const [name, pins] of PLATFORMS) {
  test(`${name}: every saved image once`, async (t) => {
    const rig = addBusyRig('a', { pins });
    rig.images = [listed(1), listed(2)];
    rig.v3.topics.images = { count: 2, last: saved(2), revision: 0 };
    const app = await openV3(t, rig);
    assert.deepEqual(names(), [1, 2]);
    rig.asked();
    rig.save(3);
    await app.settle();
    rig.save(4);
    await app.wait(10 * SECOND);
    assert.deepEqual(names(), [1, 2, 3, 4]);
    const { images, oldImages } = rig.asked();
    assert.deepEqual([images, oldImages], [0, 0]);
    const added = entry(3);
    assert.equal(added.HFR, 2.25);
    assert.equal(added.Id, `${rig.v3.session}-3`);
    assert.equal(added.FocuserPosition, pins ? 12003 : undefined);
    assert.equal(added.IsDeleted, pins ? false : undefined);
    // From the list or from the event: the same entry
    assert.deepEqual(Object.keys(added).sort(), Object.keys(entry(1)).sort());
  });
}

test('an image is deleted: it keeps its place and is marked', async (t) => {
  const rig = addBusyRig('a', { pins: true });
  const app = await openV3(t, rig);
  [1, 2, 3].forEach((number) => rig.save(number));
  await app.settle();
  rig.remove(2);
  await app.settle();
  assert.deepEqual(names(), [1, 2, 3]);
  assert.deepEqual(deleted(), [2]);
  rig.save(4);
  await app.settle();
  rig.remove(4, { lost: true });
  app.connection('v3').drop();
  await app.wait(5 * SECOND);
  assert.deepEqual(names(), [1, 2, 3, 4]);
  assert.deepEqual(deleted(), [2, 4]);
});

test('an image is deleted while the app is closed: it is not listed', async (t) => {
  const rig = addBusyRig('a', { pins: true });
  const app = await openV3(t, rig);
  [1, 2].forEach((number) => rig.save(number));
  await app.settle();
  await app.close();
  stores.api.clearAllStates();
  rig.remove(1, { lost: true });
  await app.open();
  await app.wait(5 * SECOND);
  assert.deepEqual(names(), [2]);
  assert.deepEqual(deleted(), []);
});

test('an image is deleted while the list is read', async (t) => {
  const rig = addBusyRig('a', { pins: true });
  const app = await openV3(t, rig);
  [1, 2, 3].forEach((number) => rig.save(number));
  await app.settle();
  rig.hold('/api/v3/images');
  rig.remove(1);
  await app.settle();
  rig.remove(2);
  await app.settle();
  rig.release('/api/v3/images');
  await app.wait(5 * SECOND);
  assert.deepEqual(names(), [1, 2, 3]);
  assert.deepEqual(deleted(), [1, 2]);
});

test('a new picture is fetched once, also after the app was opened again', async (t) => {
  const rig = addBusyRig('a');
  const refreshed = t.mock.method(stores.images, 'refreshImageIfChanged', async () => {
    stores.images.preparedImageFingerprint = `${rig.v3.topics.images.prepared.id}|90|1`;
  });
  const prepare = (number) =>
    rig.v3.change('images', {
      count: 0,
      revision: 0,
      prepared: { id: `${rig.v3.session}-p${number}`, date: '2026-12-25T21:30:15Z' },
    });
  const app = await openV3(t, rig);
  const count = () => refreshed.mock.callCount();
  const before = count();
  prepare(1);
  await app.wait(10 * SECOND);
  assert.equal(count(), before + 1);
  prepare(2);
  await app.settle();
  assert.equal(count(), before + 2);
});

test('a new picture did not arrive: it is asked for again, but not for ever', async (t) => {
  const rig = addBusyRig('a');
  const refreshed = t.mock.method(stores.images, 'refreshImageIfChanged', async () => {});
  const app = await openV3(t, rig);
  const before = refreshed.mock.callCount();
  const prepared = { id: `${rig.v3.session}-p1`, date: '2026-12-25T21:30:15Z' };
  rig.v3.change('images', { count: 0, revision: 0, prepared });
  await app.wait(30 * SECOND);
  assert.equal(refreshed.mock.callCount(), before + 3);
});

test('images missed: the list is read again', async (t) => {
  const rig = addBusyRig('a');
  rig.images = [listed(1)];
  rig.v3.topics.images = { count: 1, last: saved(1) };
  const app = await openV3(t, rig);
  loseSocket(rig, app);
  rig.asked();
  rig.save(2, { lost: true });
  rig.save(3, { lost: true });
  await app.wait(5 * SECOND);
  assert.deepEqual(names(), [1, 2, 3]);
  assert.equal(rig.asked().images, 1);
});

test('the list for v3 arrives after the old way has taken over', async (t) => {
  const rig = addBusyRig('a');
  rig.images = [listed(1)];
  rig.v3.topics.images = { count: 1, last: saved(1), revision: 0 };
  rig.hold('/api/v3/images');
  const app = await openV3(t, rig);
  rig.images = [listed(1), listed(2)];
  breakV3(rig, app);
  await app.wait(GIVEN_UP);
  await app.wait(SECOND);
  const held = rig.held.get('/api/v3/images');
  // The one for v3 and those of the old way
  assert.ok(held.length >= 2);
  held.reverse();
  rig.release('/api/v3/images');
  await app.settle();
  assert.deepEqual(names(), [1, 2]);
});

test('images missed while the list is read are not forgotten', async (t) => {
  const rig = addBusyRig('a');
  rig.images = [listed(1)];
  rig.v3.topics.images = { count: 1, last: saved(1) };
  rig.hold('/api/v3/images');
  const app = await openV3(t, rig);
  loseSocket(rig, app);
  rig.save(2, { lost: true });
  rig.save(3, { lost: true });
  await app.wait(4 * SECOND);
  rig.release('/api/v3/images');
  await app.wait(5 * SECOND);
  assert.deepEqual(names(), [1, 2, 3]);
});

test('the list cannot be read at first', async (t) => {
  const rig = addBusyRig('a');
  rig.images = [listed(1)];
  rig.v3.topics.images = { count: 1, last: saved(1) };
  const answer = rig.answers['/api/v3/images'];
  rig.answers['/api/v3/images'] = () => null;
  const app = await openV3(t, rig);
  assert.equal(stores.api.imageHistoryInfo, null);
  rig.answers['/api/v3/images'] = answer;
  await app.wait(3 * SECOND);
  assert.deepEqual(names(), [1]);
});

test('the last image from before the start of the plugin is not a new one', async (t) => {
  const rig = addBusyRig('a', { topics: { images: fixture('topics/images.earlier.json') } });
  await openV3(t, rig);
  assert.deepEqual(names(), []);
});
