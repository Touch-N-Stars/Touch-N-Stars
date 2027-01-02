import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runningProgress,
  sequenceHasSteps,
  sequenceImagesUnguided,
  sequenceRanThrough,
  sequenceTimeLeft,
  guidingWasStarted,
} from '../sequenceProgress.js';

const SEQ = 'NINA.Sequencer';
const FRAME = 65; // 60 s and the overhead of a frame

const loop = (Iterations, CompletedIterations = 0) => ({
  FullTypeName: `${SEQ}.Conditions.LoopCondition`,
  Status: 'CREATED',
  Iterations,
  CompletedIterations,
});
const until = (RemainingTime) => ({
  FullTypeName: `${SEQ}.Conditions.TimeCondition`,
  RemainingTime,
});
const altitude = { FullTypeName: `${SEQ}.Conditions.AltitudeCondition`, Offset: 30 };
const step = (type, props = {}) => ({
  FullTypeName: `${SEQ}.SequenceItem.${type}`,
  Status: 'CREATED',
  ...props,
});
const smart = (iterations, completed = 0, Status = 'CREATED') => ({
  Id: 'smart',
  FullTypeName: `${SEQ}.SequenceItem.Imaging.SmartExposure`,
  Status,
  Items: [step('FilterWheel.SwitchFilter'), step('Imaging.TakeExposure', { ExposureTime: 60 })],
  Conditions: [loop(iterations, completed)],
});
const box = (Items, Conditions = [], props = {}) => ({
  Id: 'box',
  Name: 'LRGB',
  FullTypeName: `${SEQ}.Container.SequentialContainer`,
  Status: 'CREATED',
  Items,
  Conditions,
  ...props,
});
const tree = (...Items) => [
  { GlobalTriggers: [] },
  { FullTypeName: `${SEQ}.Container.TargetAreaContainer`, Status: 'CREATED', Items },
];

test('adds up nested loops', () => {
  assert.deepEqual(sequenceTimeLeft(tree(box([smart(2), smart(3)], [loop(10)]))), {
    seconds: 10 * 5 * FRAME,
    atMost: false,
  });
});

test('counts what is left of the running pass and the passes after it', () => {
  // Third pass of ten, the first block done, one of three frames of the second taken
  const running = box([smart(2, 2, 'FINISHED'), smart(3, 1, 'RUNNING')], [loop(10, 2)], {
    Status: 'RUNNING',
  });
  assert.equal(sequenceTimeLeft(tree(running)).seconds, (2 + 7 * 5) * FRAME);
});

test('a time limit ends a loop, and is the latest end', () => {
  assert.deepEqual(sequenceTimeLeft(tree(box([smart(5)], [until('02:00:00')]))), {
    seconds: 7200,
    atMost: true,
  });
  // The work before it uses up a part of the time until that clock time
  assert.equal(
    sequenceTimeLeft(tree(smart(10), box([smart(5)], [until('02:00:00')]))).seconds,
    7200
  );
});

test('a loop that is through before its time limit ends earlier', () => {
  assert.deepEqual(sequenceTimeLeft(tree(box([smart(2)], [loop(2), until('02:00:00')]))), {
    seconds: 4 * FRAME,
    atMost: false,
  });
});

test('a clock time inside a repeated container cannot be told', () => {
  const inner = box([smart(5)], [until('02:00:00')]);
  assert.equal(sequenceTimeLeft(tree(box([inner], [loop(3)]))), null);
});

test('an altitude loop has no end, unless something else ends it', () => {
  assert.equal(sequenceTimeLeft(tree(box([smart(5)], [altitude]))), null);
  assert.deepEqual(sequenceTimeLeft(tree(box([smart(5)], [altitude, loop(2)]))), {
    seconds: 10 * FRAME,
    atMost: true,
  });
});

test('one unknown instruction hides the end until it is done', () => {
  const plugin = { FullTypeName: 'NINA.Plugin.TargetScheduler.TargetSchedulerContainer' };
  assert.equal(sequenceTimeLeft(tree(smart(5), plugin)), null);
  assert.equal(sequenceTimeLeft(tree(smart(5), step('Utility.WaitForAltitude'))), null);
  assert.equal(
    sequenceTimeLeft(tree(smart(5), { ...plugin, Status: 'FINISHED' })).seconds,
    5 * FRAME
  );
  assert.equal(
    sequenceTimeLeft(tree(smart(5), { ...plugin, Status: 'DISABLED' })).seconds,
    5 * FRAME
  );
});

test('parallel items take as long as the longest', () => {
  const parallel = box([smart(5), smart(2)], [], {
    FullTypeName: `${SEQ}.Container.ParallelContainer`,
  });
  assert.equal(sequenceTimeLeft(tree(parallel)).seconds, 5 * FRAME);
});

test('names the block and every loop around the running step', () => {
  const inner = box([smart(20, 4, 'RUNNING')], [loop(10, 2)], { Status: 'RUNNING' });
  const outer = box([inner], [until('01:30:00')], { Status: 'RUNNING', Id: 'outer', Name: 'M 31' });
  const { step: current, row, loops } = runningProgress(tree(outer));
  assert.equal(current.Id, 'smart');
  assert.deepEqual([row.completed, row.iterations], [4, 20]);
  assert.deepEqual(loops, [
    { id: 'box', name: 'LRGB', pass: 3, passes: 10, secondsLeft: null },
    { id: 'outer', name: 'M 31', pass: null, passes: null, secondsLeft: 5400 },
  ]);
  assert.equal(runningProgress(tree(smart(2))), null);
});

test('tells a sequence that ran through from one that is fresh or empty', () => {
  const [globals, area] = tree(smart(1));
  assert.equal(sequenceRanThrough([globals, area]), false);
  assert.equal(sequenceRanThrough([globals, { ...area, Status: 'FINISHED' }]), true);
  assert.equal(sequenceRanThrough(tree()), false);
  assert.equal(sequenceHasSteps(tree()), false);
  assert.equal(sequenceHasSteps([globals, area]), true);
  const start = {
    FullTypeName: `${SEQ}.Container.StartAreaContainer`,
    Items: [step('Camera.CoolCamera')],
  };
  assert.equal(sequenceHasSteps([globals, start, { ...area, Items: [] }]), false);
});

test('unguided: only when light frames are sure and nothing could start guiding', () => {
  const light = step('Imaging.TakeExposure', { ExposureTime: 60, ImageType: 'LIGHT' });
  const guide = step('Guider.StartGuiding');
  const unguided = (...items) => sequenceImagesUnguided([{ GlobalTriggers: [] }, box(items)]);

  assert.equal(unguided(light), true);
  assert.equal(unguided({ ...guide, Status: 'DISABLED' }, light), true);
  assert.equal(unguided(guide, box([light])), false);
  assert.equal(unguided({ ...light, ImageType: 'FLAT' }), false);
  assert.equal(unguided({ ...light, Status: 'DISABLED' }), false);
  assert.equal(unguided(light, { FullTypeName: 'Some.Plugin.StartSomething' }), false);
  assert.equal(unguided(light, step('Utility.ExternalScript')), false);
  assert.equal(sequenceImagesUnguided([]), false);
  assert.equal(sequenceImagesUnguided(undefined), false);
});

test('guiding counts as started after the last guiding step that is through', () => {
  const step = (name, Status) => ({
    FullTypeName: `NINA.Sequencer.SequenceItem.Guider.${name}, NINA.Sequencer`,
    Status,
  });
  const tree = (...Items) => [{ Items }];
  const A = [step('StartGuiding', 'FINISHED'), step('StopGuiding', 'FINISHED')];
  assert.equal(guidingWasStarted(tree()), false);
  assert.equal(guidingWasStarted(tree(A[0], step('StopGuiding', 'CREATED'))), true);
  assert.equal(guidingWasStarted(tree(...A)), false);
  assert.equal(guidingWasStarted(tree(...A, step('StartGuiding', 'CREATED'))), false);
  assert.equal(guidingWasStarted(tree(...A, step('StartGuiding', 'FINISHED'))), true);
});
