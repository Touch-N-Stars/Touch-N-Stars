// The polar alignment over v3: the page and the AAPA plugin get the messages they know from the
// socket of the ninaAPI. Contract: docs/rebuild/CONTRACT.md, "Topic `tppa`" and "TPPA commands".
import test from 'node:test';
import assert from 'node:assert/strict';
import { failed, JOB, job, noAnswer, setup, started, toasts } from './commandRig.js';
import { fixture, settle } from '../../../test-helpers/fakeRig.js';

const { default: tppa } = await import('../tppaOverV3.js');
const { default: liveState } = await import('../liveState.js');
const { useTppaStore } = await import('@/store/tppaStore');
const { default: apiService } = await import('@/services/apiService');
const store = useTppaStore();

const topic = (name) => fixture(`topics/tppa.${name}.json`);
const START = {
  Action: 'start-alignment',
  ManualMode: false,
  StartFromCurrentPosition: 'false',
  EastDirection: true,
  ExposureTime: 2.5,
  Gain: 100,
  Binning: 2,
  Filter: 'L',
};
const TYPE = 'tppa.align';

/** A rig with TPPA, and a page that shows it. */
async function open(t, { state = topic('idle'), onRequest } = {}) {
  store.$reset();
  const rig = setup(t, { onRequest, topics: { tppa: state } });
  const seen = [];
  const statuses = [];
  tppa.setStatusCallback((status) => statuses.push(status));
  // Like TppaPage.vue
  const unsubscribe = tppa.addMessageListener((message) => {
    seen.push(message);
    store.handleMessage(message);
  });
  t.mock.method(apiService, 'createSetting', async () => ({ StatusCode: 200 }));
  t.after(() => {
    tppa.disconnect();
    tppa.setStatusCallback(null);
    unsubscribe();
    store.clearRun();
  });
  await tppa.connect();
  return {
    rig,
    statuses,
    change: (next) => liveState.change('tppa', next),
    send: (message) => tppa.sendMessage(JSON.stringify(message)),
    /** What the page got since the last call. */
    take: () => seen.splice(0).map(({ Error, Response }) => Error ?? Response),
  };
}

test('every command has the address and the body of the contract', async (t) => {
  let answer;
  const page = await open(t, { onRequest: () => answer });
  for (const [name, message] of [
    ['start', START],
    ['pause', { Action: 'pause-alignment' }],
    ['resume', { Action: 'resume-alignment' }],
    ['stop', { Action: 'stop-alignment' }],
  ]) {
    const { method, path, body, status, answer: data } = fixture(`commands/tppa.${name}.json`);
    answer = { status, data };
    assert.equal(page.send(message), true);
    const sent = page.rig.requests.pop();
    assert.deepEqual([sent.method, sent.path], [method, path]);
    assert.deepEqual({ ...sent.body, requestId: '' }, { ...body, requestId: '' }, name);
    await settle();
  }
  assert.equal(page.rig.requests.length, 0);
});

test('what is not set is left out, the two that move the mount never are', async (t) => {
  const page = await open(t, { onRequest: () => started });
  page.send({
    Action: 'start-alignment',
    ManualMode: undefined,
    StartFromCurrentPosition: 'false',
  });
  const { requestId, ...body } = page.rig.requests[0].body;
  assert.ok(requestId);
  assert.deepEqual(body, { manualMode: false, startFromCurrentPosition: false });
});

test('an exposure of 0 from the settings of an older app is that of the profile', async (t) => {
  const page = await open(t, { onRequest: () => started });
  page.send({ ...START, ExposureTime: 0 });
  assert.equal('exposureTime' in page.rig.requests[0].body, false);
});

test('an alignment from the start to its end', async (t) => {
  const page = await open(t, { onRequest: () => started });
  page.take();
  page.send(START);
  await settle();
  assert.deepEqual(page.take(), ['started procedure']);
  // The topic is asked again meanwhile and does not know it yet.
  page.change({ ...topic('idle') });
  assert.equal(store.isRunning, true);

  const running = topic('running');
  page.rig.jobs(job(TYPE));
  page.change({ ...running, last: undefined });
  assert.deepEqual(page.take(), [{ Status: 'Solving image', Progress: 0.5 }]);
  page.change(running);
  const [{ AzimuthError, TotalError }] = page.take();
  assert.deepEqual([AzimuthError, TotalError], [0.25, 0.2795]);
  // The same measurement is told once.
  page.change({ ...running, status: 'Settling', progress: undefined });
  assert.deepEqual(page.take(), [{ Status: 'Settling', Progress: -1 }]);

  page.change(topic('finished'));
  assert.deepEqual(page.take(), ['stopped procedure']);
  assert.equal(store.phase, 'result');
  assert.equal(store.result.totalDeg, 0.2795);
  page.rig.jobs(job(TYPE, 'succeeded', { result: running.last }));
  await settle();
  assert.deepEqual([store.problem, page.rig.shown], [null, []]);
});

for (const [name, isPause, last] of [
  ['running', false, { Status: 'Solving image', Progress: 0.5 }],
  ['paused', true, { Status: 'Paused', Progress: -1 }],
]) {
  test(`the app is opened again, ${name}: the page shows where it stands`, async (t) => {
    const page = await open(t, { state: topic(name) });
    assert.deepEqual([store.phase, store.isPause], ['adjusting', isPause]);
    const [measurement, state] = page.take();
    assert.equal(measurement.TotalError, topic(name).last.TotalError);
    assert.deepEqual(state, last);
    assert.equal(store.measurement.at, Date.parse(topic(name).last.date));
    assert.equal(store.tolerance, topic(name).last.AlignmentTolerance);
  });
}

test('the app is opened again after the end: the old alignment is not shown as a new result', async (t) => {
  const page = await open(t, { state: topic('finished') });
  assert.deepEqual(page.take(), ['stopped procedure']);
  assert.deepEqual([store.phase, store.stoppedAfterRun], ['idle', false]);
});

test('it ended while the rig could not be reached: the result is shown', async (t) => {
  const page = await open(t, { state: topic('running') });
  tppa.disconnect();
  page.change({ ...topic('finished') });
  await tppa.connect();
  assert.equal(store.phase, 'result');
});

test('a page that opens later hears where it stands, others only what is new', async (t) => {
  await open(t, { state: topic('running') });
  for (const [replay, count] of [
    [true, 2],
    [false, 0],
  ]) {
    const seen = [];
    const unsubscribe = tppa.addMessageListener((message) => seen.push(message), { replay });
    t.after(unsubscribe);
    assert.equal(seen.length, count);
  }
});

test('stopped on the page: the result stays while TPPA is still ending', async (t) => {
  const answers = [];
  const page = await open(t, {
    state: topic('running'),
    onRequest: () => new Promise((resolve) => answers.push(resolve)),
  });
  page.send({ Action: 'stop-alignment' });
  // Like TppaPage.vue
  page.send({ Action: 'pause-alignment' });
  store.endRun();
  await page.rig.wait(5000);
  page.change({ ...topic('running'), status: 'Still at it' });
  assert.equal(store.phase, 'result');
  page.change({ ...topic('finished'), result: 'stopped' });
  answers[0]({ status: 200, data: {} });
  await settle();
  assert.equal(store.phase, 'result');
  assert.equal(store.result.finishedBelow, undefined);
  assert.deepEqual(page.rig.paths(), ['POST /api/v3/tppa/stop']);
  assert.deepEqual(page.rig.shown, []);
});

test('the stop fails: the alignment is shown again', async (t) => {
  const page = await open(t, {
    state: topic('running'),
    onRequest: () => ({ status: 500, data: { code: 'tppa.notStopped', message: 'still running' } }),
  });
  page.send({ Action: 'stop-alignment' });
  store.endRun();
  await settle();
  assert.equal(store.phase, 'adjusting');
  assert.equal(page.rig.shown.length, 1);
});

test('paused and resumed at the computer', async (t) => {
  const page = await open(t, { state: topic('running') });
  page.take();
  page.change(topic('paused'));
  assert.equal(store.isPause, true);
  assert.equal(page.take().at(-1).Status, 'Paused');
  // TPPA says nothing for a moment
  page.change({ ...topic('running'), status: undefined });
  assert.equal(store.isPause, false);
});

test('a pause and a stop that are refused are told', async (t) => {
  const page = await open(t, {
    state: topic('running'),
    onRequest: ({ path }) =>
      path.endsWith('pause')
        ? { status: 409, data: { code: 'tppa.notRunning', message: 'nothing to pause' } }
        : { status: 500, data: { code: 'tppa.notStopped', message: 'still running' } },
  });
  // The button is ahead of the rig.
  store.isPause = true;
  page.send({ Action: 'pause-alignment' });
  await settle();
  assert.equal(store.isPause, false);
  page.send({ Action: 'stop-alignment' });
  await settle();
  assert.deepEqual(
    page.rig.shown.map(({ message, autoClose }) => [message, autoClose]),
    [
      ['nothing to pause', false],
      ['still running', false],
    ]
  );
  assert.equal(store.isRunning, true);
  assert.equal(page.rig.requests.length, 2, 'each was sent once');
});

for (const [name, onRequest, end] of [
  ['at once', () => ({ status: 409, data: { code: 'tppa.busy', message: 'no' } })],
  ['by TPPA', () => started, failed(TYPE, 'tppa.refused', 'no')],
]) {
  test(`a start that is refused ${name}: the page says why and is not running`, async (t) => {
    const page = await open(t, { onRequest });
    page.take();
    page.send(START);
    store.setRunning(true);
    await settle();
    if (end) page.rig.jobs(end);
    await settle();
    assert.equal(store.problem.key, 'validation');
    assert.ok(store.problem.detail);
    assert.equal(store.isRunning, false);
    const messages = page.take();
    assert.deepEqual(messages.slice(-2), [store.problem.detail, 'stopped procedure']);
  });
}

test('it breaks off while running: told, not as a refused start', async (t) => {
  const page = await open(t, { onRequest: () => started });
  page.send(START);
  await settle();
  page.rig.jobs(job(TYPE));
  page.change(topic('running'));
  page.change({ ...topic('finished'), result: 'failed' });
  page.rig.jobs(failed(TYPE, 'tppa.failed', 'gave up'));
  await settle();
  assert.equal(store.problem, null);
  assert.equal(page.rig.shown.at(-1).message, 'gave up');
  assert.equal(store.isRunning, false);
});

test('stopped by the user, also at the computer: no error', async (t) => {
  const page = await open(t, { onRequest: () => started });
  page.send(START);
  await settle();
  page.rig.jobs(job(TYPE));
  page.change(topic('running'));
  page.change({ ...topic('finished'), result: 'stopped' });
  page.rig.jobs(job(TYPE, 'canceled'));
  await settle();
  assert.deepEqual([store.problem, page.rig.shown, store.isRunning], [null, [], false]);
});

test('the answer to the start is lost: sent once, and the topic tells that it runs', async (t) => {
  const page = await open(t, {
    onRequest: () => {
      throw noAnswer();
    },
  });
  page.send(START);
  await settle();
  assert.equal(store.problem.key, 'validation');
  page.change(topic('running'));
  assert.deepEqual([store.isRunning, store.problem], [true, null]);
  await page.rig.wait(30000);
  assert.equal(page.rig.requests.length, 1);
});

test('stop during the start goes out at once', async (t) => {
  const waiting = [];
  const page = await open(t, {
    onRequest: ({ path }) =>
      path.endsWith('start')
        ? new Promise((resolve) => waiting.push(() => resolve(started)))
        : { status: 200, data: {} },
  });
  page.send(START);
  page.send({ Action: 'stop-alignment' });
  assert.deepEqual(page.rig.paths(), ['POST /api/v3/tppa/start', 'POST /api/v3/tppa/stop']);
  waiting.forEach((answer) => answer());
  await settle();
  page.rig.jobs({ ...job(TYPE, 'canceled'), id: JOB });
  await settle();
  assert.equal(store.isRunning, false);
  assert.equal(page.take().at(-1), 'stopped procedure');
});

test('closed: nothing goes out, and the next rig does not get the alignment of this one', async (t) => {
  const page = await open(t, { state: topic('running') });
  page.take();
  tppa.disconnect();
  assert.deepEqual(page.statuses, ['connected', 'Closed']);
  assert.equal(page.send(START), false);
  assert.equal(page.rig.requests.length, 0);
  await tppa.connect();
  assert.deepEqual(page.take(), []);
  assert.equal(toasts.newMessage, false);
});

const FAILED = { ...topic('finished'), result: 'failed' };
const reasonOf = (startedAt, endedAt) => ({
  ...failed(TYPE, 'tppa.failed', 'TPPA gave up'),
  startedAt,
  endedAt,
});

test('no answers for a while: an alignment that runs has not failed, and its real end is told', async (t) => {
  let isDown = false;
  const page = await open(t, {
    onRequest: () => {
      if (isDown) throw noAnswer();
      return started;
    },
  });
  page.send(START);
  await settle();
  page.rig.jobs(job(TYPE));
  page.change(topic('running'));
  isDown = true;
  liveState.suspend();
  await page.rig.wait(40000);
  assert.equal(store.isRunning, true);
  assert.deepEqual(page.rig.shown, []);
  isDown = false;
  page.change(FAILED);
  await settle();
  assert.equal(store.isRunning, false);
  assert.equal(page.rig.shown.length, 1);
});

for (const steps of [
  ['jobs', 'tppa'],
  ['tppa', 'jobs'],
]) {
  test(`a failure is told once, the topic ${steps[0]} comes first`, async (t) => {
    const page = await open(t, { onRequest: () => started });
    page.send(START);
    await settle();
    page.rig.jobs(job(TYPE));
    page.change(topic('running'));
    for (const step of steps) {
      if (step === 'jobs') page.rig.jobs(reasonOf(FAILED.startedAt, FAILED.endedAt));
      else page.change(FAILED);
      await settle();
    }
    assert.equal(page.rig.shown.length, 1);
  });
}

for (const [name, endedAt, hasReason] of [
  ['with its reason', FAILED.endedAt, true],
  ['not with that of the one before', '2026-12-25T20:00:00Z', false],
]) {
  test(`an alignment that nobody here has started fails: told, ${name}`, async (t) => {
    const page = await open(t, { state: topic('running') });
    page.rig.jobs(reasonOf('2026-12-25T19:00:00Z', endedAt));
    page.take();
    page.change(FAILED);
    await settle();
    assert.equal(page.rig.shown.length, 1);
    const [error, end] = page.take().slice(-2);
    assert.equal(Boolean(error), hasReason);
    assert.equal(end, 'stopped procedure');
  });
}

test('an old failure is no news when the app is opened', async (t) => {
  const page = await open(t, { state: FAILED });
  assert.deepEqual(page.rig.shown, []);
});

test('pausing: the page still offers to go on, also when it is opened then', async (t) => {
  const page = await open(t, { state: topic('running') });
  page.change({ ...topic('running'), state: 'pausing' });
  assert.equal(store.isPause, true);
  store.isPause = false;
  t.after(tppa.addMessageListener(() => {}, { replay: true }));
  assert.equal(store.isPause, true);
  page.change(topic('running'));
  assert.equal(store.isPause, false);
});

test('the button does not jump back before the topic has caught up', async (t) => {
  const page = await open(t, { state: topic('running') });
  const running = (status) => page.change({ ...topic('running'), status });
  for (const [Action, isPause, state] of [
    ['pause-alignment', true, 'paused'],
    ['resume-alignment', false, 'running'],
  ]) {
    page.send({ Action });
    // Like ButtonPause.vue
    store.isPause = isPause;
    if (isPause) running('Solving');
    else page.change({ ...topic('paused'), status: 'Still waiting' });
    assert.equal(store.isPause, isPause);
    page.change(topic(state));
    assert.equal(store.isPause, isPause);
  }
  // Somebody else pauses it.
  page.change(topic('paused'));
  assert.equal(store.isPause, true);
  // TPPA does not follow.
  page.send({ Action: 'resume-alignment' });
  await page.rig.wait(4000);
  page.change({ ...topic('paused'), status: 'Waiting' });
  assert.equal(store.isPause, true);
});

test('what the old address says about a paused alignment does not count', async (t) => {
  await open(t, { state: topic('paused') });
  t.mock.method(apiService, 'getTppaInfo', async () => ({ Success: true, IsRunning: false }));
  assert.equal(store.isRunning, true);
  await store.fetchInfo();
  assert.equal(store.isRunning, true);
});
