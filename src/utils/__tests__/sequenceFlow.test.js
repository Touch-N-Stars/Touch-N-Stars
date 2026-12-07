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

// ---------------------------------------------------------------------------------------------
// Editing

test('locateEntity: list, index, owner and list kind; areas and root are no entity', async () => {
  const { locateEntity, flowKindOf } = await import('@/utils/sequenceFlow');
  const data = tree();
  const lrgb = locateEntity(data, 'lrgb');
  assert.equal(lrgb.owner.Id, 'm31');
  assert.equal(lrgb.listKey, 'Items');
  assert.equal(lrgb.index, 2);
  assert.equal(flowKindOf(lrgb), 'container');
  assert.equal(flowKindOf(locateEntity(data, 'R')), 'step');
  assert.equal(flowKindOf(locateEntity(data, 'af60')), 'trigger');
  assert.equal(flowKindOf(locateEntity(data, 'loop3')), 'condition');
  assert.equal(flowKindOf(locateEntity(data, 'flip')), 'global');
  assert.equal(locateEntity(data, 'targets'), null);
  assert.equal(locateEntity(data, 'root'), null);
  assert.equal(locateEntity(data, 'nope'), null);
});

test('insertPoint: before the first, after the one before, into an empty owner', async () => {
  const { insertPoint } = await import('@/utils/sequenceFlow');
  const list = [step('a'), step('b')];
  assert.deepEqual(insertPoint(list, 'c', 0), { targetId: 'a', insertAfter: false });
  assert.deepEqual(insertPoint(list, 'c', 1), { targetId: 'a', insertAfter: true });
  assert.deepEqual(insertPoint(list, 'c', 2), { targetId: 'b', insertAfter: true });
  assert.deepEqual(insertPoint(list, 'c', 9), { targetId: 'b', insertAfter: true });
  assert.deepEqual(insertPoint([], 'c', 0), { targetId: 'c', insertAfter: null });
  assert.deepEqual(insertPoint(undefined, 'c', 0), { targetId: 'c', insertAfter: null });
});

test('stepMoves: up/down within the own list, none at the ends or for global triggers', async () => {
  const { stepMoves } = await import('@/utils/sequenceFlow');
  const data = tree();
  assert.deepEqual(stepMoves(data, 'lum'), {
    up: { targetId: 'slew', insertAfter: false },
    down: { targetId: 'lrgb', insertAfter: true },
  });
  assert.deepEqual(stepMoves(data, 'slew').up, null);
  assert.deepEqual(stepMoves(data, 'lrgb').down, null);
  // A single condition has nowhere to go.
  assert.deepEqual(stepMoves(data, 'loop3'), { up: null, down: null });
  assert.deepEqual(stepMoves(data, 'flip'), { up: null, down: null });
  assert.deepEqual(stepMoves(data, 'nope'), { up: null, down: null });
});

test('moveTargets: other containers that take steps, never itself or its insides', async () => {
  const { moveTargets, TARGET_SCHEDULER_CONTAINER } = await import('@/utils/sequenceFlow');
  const data = tree();
  data[2].Items.push(container('ts', [], { FullTypeName: TARGET_SCHEDULER_CONTAINER }));

  // 'L' sits in lrgb: everything else that takes steps, appended at its end.
  const forL = moveTargets(data, 'L');
  assert.deepEqual(
    forL.map((t) => t.id),
    ['start', 'targets', 'm31', 'deep', 'end']
  );
  assert.deepEqual(forL.find((t) => t.id === 'deep').path, ['targets', 'm31', 'lrgb', 'deep']);
  assert.deepEqual(forL.find((t) => t.id === 'end').position, {
    targetId: 'park',
    insertAfter: true,
  });

  // lrgb cannot move into itself or into 'deep' inside it.
  assert.deepEqual(
    moveTargets(data, 'lrgb').map((t) => t.id),
    ['start', 'targets', 'end']
  );
  // An empty container is entered.
  data[3].Items = [];
  assert.deepEqual(moveTargets(data, 'L').find((t) => t.id === 'end').position, {
    targetId: 'end',
    insertAfter: null,
  });
  // Triggers and conditions stay in their list.
  assert.deepEqual(moveTargets(data, 'af60'), []);
  assert.deepEqual(moveTargets(data, 'loop3'), []);
});

test('findCreated: the first new entity in tree order, with its kind and owner', async () => {
  const { collectIds, findCreated } = await import('@/utils/sequenceFlow');
  const data = tree();
  const known = collectIds(data);
  assert.equal(known.has('flip'), true);
  assert.equal(known.has('loop3'), true);
  assert.equal(findCreated(data, known), null);

  // A new container brings its own step; the container is what was created.
  data[2].Items[0].Items.splice(1, 0, container('copy', [step('copyStep')]));
  assert.deepEqual(
    (({ entity, kind, ownerId }) => [entity.Id, kind, ownerId])(findCreated(data, known)),
    ['copy', 'container', 'm31']
  );

  const fresh = tree();
  fresh[0].GlobalTriggers.push(step('dither'));
  const created = findCreated(fresh, collectIds(tree()));
  assert.equal(created.kind, 'global');
  assert.equal(created.ownerId, 'root');
});

test('isShown: nodes, blocks, triggers and conditions of the level - not inside cards', async () => {
  const { isShown } = await import('@/utils/sequenceFlow');
  const phone = buildFlowModel(tree(), { inlineDepth: 1 });
  assert.equal(isShown(phone, 'm31'), true);
  assert.equal(isShown(phone, 'af60'), true);
  assert.equal(isShown(phone, 'alt30'), true);
  assert.equal(isShown(phone, 'flip'), true);
  // lrgb is a card on a phone: the card shows, its steps do not.
  assert.equal(isShown(phone, 'lrgb'), false);
  assert.equal(isShown(phone, 'L'), false);
  assert.equal(isShown(phone, 'loop3'), false);
  assert.equal(isShown(buildFlowModel(tree(), { inlineDepth: 2 }), 'L'), true);
});

test('canReceiveItems: containers except Target Scheduler, never steps', async () => {
  const { canReceiveItems, TARGET_SCHEDULER_CONTAINER } = await import('@/utils/sequenceFlow');
  assert.equal(canReceiveItems(container('c', [])), true);
  assert.equal(
    canReceiveItems(container('ts', [], { FullTypeName: TARGET_SCHEDULER_CONTAINER })),
    false
  );
  assert.equal(canReceiveItems(step('s')), false);
  assert.equal(canReceiveItems({ FullTypeName: SMART, Items: [] }), false);
});
