import test from 'node:test';
import assert from 'node:assert/strict';

const {
  isFlowContainer,
  isParallelContainer,
  leafSteps,
  hasRunningDescendant,
  findChain,
  buildFlowModel,
  runningStep,
  allSteps,
} = await import('@/utils/sequenceFlow');

const SMART = 'NINA.Sequencer.SequenceItem.Imaging.SmartExposure';
const step = (Id, Status = 'CREATED', extra = {}) => ({ Id, Name: Id, Status, ...extra });
const container = (Id, Items, extra = {}) => ({
  Id,
  Name: Id,
  Status: 'CREATED',
  Items,
  Triggers: [],
  Conditions: [],
  ...extra,
});

// Root, Start, Targets (M31 with a nested LRGB loop holding a deeper block), End.
function tree() {
  const deep = container('deep', [step('d1')]);
  const lrgb = container('lrgb', [step('L'), step('R'), deep], {
    Conditions: [step('loop3')],
  });
  const m31 = container(
    'm31',
    [step('slew', 'FINISHED'), step('lum', 'RUNNING', { FullTypeName: SMART, Items: [] }), lrgb],
    { Triggers: [step('af60')], Conditions: [step('alt30')] }
  );
  return [
    { Id: 'root', GlobalTriggers: [step('flip')] },
    container('start', [step('cool', 'FINISHED')]),
    container('targets', [m31], { Triggers: [step('areaTrigger')] }),
    container('end', [step('park')]),
  ];
}

test('isFlowContainer: composite items count as one step', () => {
  assert.equal(isFlowContainer(container('c', [])), true);
  assert.equal(isFlowContainer({ FullTypeName: SMART, Items: [] }), false);
  assert.equal(isFlowContainer(step('x')), false);
});

test('leafSteps: nested containers included, in sequence order', () => {
  const m31 = tree()[2].Items[0];
  assert.deepEqual(
    leafSteps(m31).map((s) => s.Id),
    ['slew', 'lum', 'L', 'R', 'd1']
  );
});

test('buildFlowModel root: one phase block per area, global triggers kept', () => {
  const model = buildFlowModel(tree(), { inlineDepth: 1 });
  assert.equal(model.focused, false);
  assert.deepEqual(
    model.blocks.map((b) => [b.id, b.phase]),
    [
      ['start', true],
      ['targets', true],
      ['end', true],
    ]
  );
  assert.deepEqual(
    model.globalTriggers.map((t) => t.Id),
    ['flip']
  );
});

test('buildFlowModel: phone opens one container level, deeper ones become cards', () => {
  const m31 = buildFlowModel(tree(), { inlineDepth: 1 }).blocks[1].children[0];
  assert.equal(m31.kind, 'container');
  const lrgb = m31.children[2];
  assert.equal(lrgb.kind, 'card');
  assert.equal(lrgb.stepCount, 3);
  assert.equal(lrgb.conditionCount, 1);
  assert.equal(lrgb.triggerCount, 0);
  // The Smart Exposure is a step, not a block.
  assert.equal(m31.children[1].kind, 'item');
});

test('buildFlowModel: tablet opens one more level', () => {
  const m31 = buildFlowModel(tree(), { inlineDepth: 2 }).blocks[1].children[0];
  const lrgb = m31.children[2];
  assert.equal(lrgb.kind, 'container');
  assert.equal(lrgb.children[2].kind, 'card');
});

test('buildFlowModel focused: breadcrumb and inherited triggers of every container around it', () => {
  const model = buildFlowModel(tree(), { focusId: 'lrgb', inlineDepth: 1 });
  assert.equal(model.focused, true);
  assert.deepEqual(
    model.breadcrumb.map((c) => c.id),
    ['targets', 'm31', 'lrgb']
  );
  assert.deepEqual(
    model.inheritedTriggers.map((t) => [t.trigger.Id, t.ownerId]),
    [
      ['areaTrigger', 'targets'],
      ['af60', 'm31'],
    ]
  );
  assert.equal(model.blocks.length, 1);
  assert.equal(model.blocks[0].id, 'lrgb');
  assert.equal(model.blocks[0].phase, false);
  // Depth counts from the focused level again: its child container opens in place.
  assert.equal(model.blocks[0].children[2].kind, 'container');
});

test('buildFlowModel: a focus that no longer exists falls back to the root', () => {
  const model = buildFlowModel(tree(), { focusId: 'gone' });
  assert.equal(model.focused, false);
  assert.equal(model.blocks.length, 3);
});

test('findChain: null for steps and unknown ids', () => {
  const areas = tree().slice(1);
  assert.equal(findChain(areas, 'slew'), null);
  assert.equal(findChain(areas, null), null);
  assert.deepEqual(
    findChain(areas, 'deep').map((c) => c.Id),
    ['targets', 'm31', 'lrgb', 'deep']
  );
});

test('hasRunningDescendant: a running step or trigger anywhere below marks the card', () => {
  const lrgb = tree()[2].Items[0].Items[2];
  assert.equal(hasRunningDescendant(lrgb), false);
  lrgb.Items[2].Items[0].Status = 'RUNNING';
  assert.equal(hasRunningDescendant(lrgb), true);

  const other = container('o', [
    container('inner', [step('a')], { Triggers: [step('t', 'RUNNING')] }),
  ]);
  assert.equal(hasRunningDescendant(other), true);
});

test('runningStep and allSteps', () => {
  const data = tree();
  assert.equal(runningStep(data).Id, 'lum');
  assert.deepEqual(
    allSteps(data).map((s) => s.Id),
    ['cool', 'slew', 'lum', 'L', 'R', 'd1', 'park']
  );
  assert.equal(runningStep([{ Id: 'root' }]), null);
  assert.deepEqual(allSteps(undefined), []);
});

test('entityName: Name first, else the type name split into words', async () => {
  const { entityName } = await import('@/utils/sequenceFlow');
  assert.equal(entityName({ Name: 'AF', FullTypeName: 'X.Y' }), 'AF');
  assert.equal(
    entityName({ FullTypeName: 'NINA.Sequencer.Trigger.AutofocusAfterTimeTrigger' }),
    'Autofocus After Time Trigger'
  );
  assert.equal(entityName(null), '');
});

test('parallel containers are marked on blocks and cards', () => {
  const PARALLEL = 'NINA.Sequencer.Container.ParallelContainer';
  const par = container('par', [step('cool'), step('dome')], { FullTypeName: PARALLEL });
  const data = [
    { Id: 'root' },
    container('targets', [
      container('m', [
        par,
        container('seq', [container('innerPar', [], { FullTypeName: PARALLEL })]),
      ]),
    ]),
  ];
  assert.equal(isParallelContainer(par), true);
  assert.equal(isParallelContainer(container('x', [])), false);

  const m = buildFlowModel(data, { inlineDepth: 2 }).blocks[0].children[0];
  assert.equal(m.parallel, false);
  assert.equal(m.children[0].parallel, true);
  // Too deep to open in place: the card still says it runs in parallel.
  const card = m.children[1].children[0];
  assert.equal(card.kind, 'card');
  assert.equal(card.parallel, true);
});
