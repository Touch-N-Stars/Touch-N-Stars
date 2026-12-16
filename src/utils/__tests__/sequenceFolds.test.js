import test from 'node:test';
import assert from 'node:assert/strict';

const { GLOBAL_FOLD_ID, syncFolds } = await import('@/utils/sequenceFolds');
const { TARGET_SCHEDULER_CONTAINER } = await import('@/utils/sequenceFlow');

const box = (Id, Name, Items = [], extra = {}) => ({ Id, Name, Items, ...extra });
const tree = (root, targets) => [
  { Id: root, GlobalTriggers: [] },
  box(`${root}-start`, 'Start'),
  box(`${root}-targets`, 'Targets', targets),
  box(`${root}-end`, 'End'),
];

function toggle(data, state, id) {
  const folded = { ...state.folded, [id]: !state.folded[id] };
  return syncFolds(data, { ...state, folded }, state.saved);
}

test('everything starts open except the Target Scheduler container', () => {
  const ts = box('ts', 'Scheduler', [], { FullTypeName: TARGET_SCHEDULER_CONTAINER });
  const state = syncFolds(tree('r', [box('m31', 'M31'), ts]), null, {});
  assert.equal(state.folded.m31, false);
  assert.equal(state.folded.ts, true);
  assert.deepEqual(state.saved, {}, 'defaults are not saved');

  const opened = toggle(tree('r', [box('m31', 'M31'), ts]), state, 'ts');
  assert.deepEqual(opened.saved, { 'area2/Scheduler#0': false });
});

test('a fold is found again after a reload with new Ids', () => {
  const first = tree('r', [box('id_5', 'M31', [box('id_6', 'LRGB')]), box('id_7', 'M42')]);
  let state = syncFolds(first, null, {});
  state = toggle(first, state, 'id_6');
  state = toggle(first, state, 'r-end');
  state = toggle(first, state, GLOBAL_FOLD_ID);

  // The same Ids now belong to other containers, as after a restart of NINA.
  const second = tree('r', [box('id_6', 'M31', [box('id_7', 'LRGB')]), box('id_5', 'M42')]);
  const restored = syncFolds(second, null, state.saved);
  assert.deepEqual(
    [restored.folded.id_7, restored.folded.id_6, restored.folded.id_5],
    [true, false, false]
  );
  assert.equal(restored.folded['r-end'], true);
  assert.equal(restored.folded[GLOBAL_FOLD_ID], true);
});

test('a fold follows its container through a move, a rename and a removed sibling', () => {
  const before = tree('r', [box('a', 'M31'), box('b', 'M31')]);
  let state = toggle(before, syncFolds(before, null, {}), 'b');
  assert.deepEqual(state.saved, { 'area2/M31#1': true });

  state = syncFolds(tree('r', [box('b', 'M31'), box('a', 'M31')]), state, state.saved);
  assert.deepEqual([state.folded.a, state.folded.b], [false, true]);
  assert.deepEqual(state.saved, { 'area2/M31#0': true });

  state = syncFolds(tree('r', [box('b', 'M33')]), state, state.saved);
  assert.deepEqual(state.saved, { 'area2/M33#0': true });

  state = syncFolds(tree('r', []), state, state.saved);
  assert.deepEqual(state.saved, {}, 'a removed container leaves nothing behind');
});

test('a new container does not take over the fold of its neighbor', () => {
  const before = tree('r', [box('a', 'M31')]);
  const state = toggle(before, syncFolds(before, null, {}), 'a');
  const after = syncFolds(tree('r', [box('new', 'M31'), box('a', 'M31')]), state, state.saved);
  assert.deepEqual([after.folded.new, after.folded.a], [false, true]);
});

test('another sequence keeps the folds of the first one', () => {
  const first = tree('r1', [box('a', 'M31')]);
  const state = toggle(first, syncFolds(first, null, {}), 'a');
  const other = syncFolds(tree('r2', [box('x', 'M42')]), state, state.saved);
  assert.equal(other.folded.x, false);
  const back = syncFolds(tree('r3', [box('y', 'M31')]), other, other.saved);
  assert.equal(back.folded.y, true);
});

test('the number of saved positions is limited, the current sequence wins', () => {
  const old = Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`area2/T${i}#0`, true]));
  const data = tree('r', [box('a', 'M31')]);
  const state = toggle(data, syncFolds(data, null, old), 'a');
  assert.equal(Object.keys(state.saved).length, 500);
  assert.equal(state.saved['area2/M31#0'], true);
});
