// Livestack over v3: the page gets the answers and events it knows from the ninaAPI. Contract:
// docs/rebuild/CONTRACT.md, "Topic `livestack`" and "Livestack commands".
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCommands, failed, setup, started, watch } from './commandRig.js';
import { fixture, settle } from '../../../test-helpers/fakeRig.js';

const { default: apiService } = await import('@/services/apiService');
const { default: liveState } = await import('../liveState.js');
const { livestackTopic } = await import('../livestackOverV3.js');
const { useLivestackStore } = await import('@/plugins/livestack/store/livestackStore');

const topic = (name) => fixture(`topics/livestack.${name}.json`);
const RUNNING = topic('running');
const [M31] = RUNNING.targets;
const withStacks = (change) => ({ ...RUNNING, targets: [{ ...M31, stacks: change(M31.stacks) }] });

function open(t, { state = RUNNING, ...options } = {}) {
  const rig = setup(t, { topics: { livestack: state }, ...options });
  const told = [];
  t.after(livestackTopic.addListener(({ Response }) => told.push(Response)));
  return {
    rig,
    change: (next) => liveState.change('livestack', next),
    take: () => told.splice(0).map(({ Event, ...rest }) => [Event, ...Object.values(rest)]),
  };
}

test('every command has the address and the body of the contract', async (t) => {
  // checkCommands() has a rig of its own, without the topic.
  t.mock.method(liveState, 'delivered', (name) => (name === 'livestack' ? RUNNING : []));
  await checkCommands(t, [
    ['livestack.start', () => apiService.livestackStart()],
    ['livestack.stop', () => apiService.livestackStop()],
    ['livestack.reset', () => apiService.livestackReset(), 'livestack.reset'],
    [
      'livestack.combine',
      () => apiService.livestackCreateRgb('M 31', 'Red', 'Green', 'Blue'),
      'livestack.combine',
    ],
    [
      'livestack.remove-combination',
      () => apiService.livestackDeleteRgb('M 31'),
      'livestack.removeCombination',
    ],
  ]);
});

test('the page opens: state, stacks and counts come from the topic, without a request', async (t) => {
  const { rig } = open(t);
  assert.equal((await apiService.livestackStatus()).Response, 'running');
  const store = useLivestackStore();
  store.$reset();
  await store.checkImageAvailability();
  assert.deepEqual(
    store.availableImages.map(({ target, filter, count }) => [target, filter, count]),
    [
      ['M 31', 'Red', 4],
      ['M 31', 'Green', 3],
      ['M 31', 'Blue', 2],
      ['M 31', 'RGB', '4 | 3 | 2'],
    ]
  );
  await store.loadRgbCandidates();
  assert.deepEqual(store.rgbCandidates, [
    {
      Target: 'M 31',
      Filters: ['Red', 'Green', 'Blue'],
      HasRgb: true,
      SuggestedRed: 'Red',
      SuggestedGreen: 'Green',
      SuggestedBlue: 'Blue',
    },
  ]);
  assert.deepEqual([rig.requests, rig.old], [[], []]);
});

test('a stack without a picture is not offered', async (t) => {
  open(t, { state: withStacks(([red]) => [{ ...red, imageId: undefined }]) });
  assert.deepEqual((await apiService.livestackImageAvailable()).Response, []);
});

test('changes are told once, and only what has changed', (t) => {
  const page = open(t);
  const more = withStacks(([red, ...rest]) => [{ ...red, count: 5, imageId: 'x-9' }, ...rest]);
  page.change(more);
  assert.deepEqual(page.take(), [['STACK-UPDATED', 'M 31', 'Red']]);
  // The same again, as in every pass of the polling
  page.rig.read([], { topics: { jobs: [], livestack: more } });
  assert.deepEqual(page.take(), []);
  page.change({ ...more, state: 'stopping' });
  page.change({ ...more, state: 'stopped' });
  assert.deepEqual(page.take(), [
    ['STACK-STATUS', 'stopping'],
    ['STACK-STATUS', 'stopped'],
  ]);
});

test('a combination comes and goes, a reset by somebody else', (t) => {
  const page = open(t);
  page.change(withStacks((stacks) => stacks.filter(({ isColor }) => !isColor)));
  assert.deepEqual(page.take(), [['STACK-RGB-REMOVED']]);
  page.change(RUNNING);
  assert.deepEqual(page.take(), [['STACK-RGB-CREATED'], ['STACK-UPDATED', 'M 31', 'RGB']]);
  page.change({ ...RUNNING, targets: [] });
  assert.deepEqual(page.take(), [['STACK-RESET']]);
  // The first stack after it
  page.change(RUNNING);
  assert.ok(page.take().some(([event, , filter]) => event === 'STACK-UPDATED' && filter === 'Red'));
});

test('the picture of a stack is asked for by its id', async (t) => {
  const { rig } = open(t, { onRequest: () => ({ status: 200, data: new Blob(['jpg']) }) });
  const url = await apiService.getLivestackImage('M 31', 'Green', 80, 100);
  URL.revokeObjectURL(url);
  assert.deepEqual(rig.paths(), [`GET /api/v3/livestack/images/${M31.stacks[1].imageId}`]);
});

test('a picture that is gone is an error for the page', async (t) => {
  open(t, {
    onRequest: () => ({ status: 404, data: { code: 'livestack.notFound', message: 'gone' } }),
  });
  await assert.rejects(apiService.getLivestackImage('M 31', 'Green'), /gone/);
});

test('a combination that fails says why', async (t) => {
  const { rig } = open(t, { onRequest: () => started });
  const result = watch(apiService.livestackCreateRgb('M 31', 'Red', 'Green', 'Blue'));
  await settle();
  rig.jobs(failed('livestack.combine', 'livestack.combineFailed', 'different sizes'));
  await settle();
  assert.deepEqual([result.value.Success, result.value.Error], [false, 'different sizes']);
});

test('Livestack is not installed: stopped, nothing to show', async (t) => {
  open(t, { state: topic('notAvailable') });
  assert.equal((await apiService.livestackStatus()).Response, 'stopped');
  assert.deepEqual((await apiService.livestackRgbAvailable()).Response, []);
});

for (const [name, options] of [
  ['the old mode', { mode: 'legacy' }],
  ['a rig whose v3 has no Livestack', {}],
]) {
  test(`${name} keeps the old way`, async (t) => {
    const rig = setup(t, options);
    assert.equal(livestackTopic.isDelivered(), false);
    await apiService.livestackStart();
    await apiService.livestackStatus();
    assert.deepEqual(
      rig.old.map((path) => path.replace(/^.*(?=\/livestack)/, '')),
      ['/livestack/start', '/livestack/status']
    );
    assert.equal(rig.requests.length, 0);
  });
}
