// View model of the sequence flow view: the /sequence/current tree turned into blocks, step
// nodes and collapsed cards, plus the helpers its detail panel needs. Pure functions over the
// store's tree, so the rules (how deep a level opens, what a trigger reaches) are testable
// without rendering.
//
// The tree as the store holds it: data[0] carries the GlobalTriggers, data[1..] are the areas
// (Start, Targets, End). Each area is a container like any other: Items, Triggers, Conditions.

import { isCompositeItem } from '@/utils/sequenceStatus';

// Containers the flow draws as blocks. Composite items (Smart Exposure, Take Many Exposures,
// the flat items) are NINA containers too, but every view treats them as one step.
export function isFlowContainer(item) {
  return Array.isArray(item?.Items) && !isCompositeItem(item);
}

const PARALLEL_CONTAINER = 'NINA.Sequencer.Container.ParallelContainer';

// The items of a parallel container all start at once instead of one after another.
export function isParallelContainer(item) {
  return item?.FullTypeName === PARALLEL_CONTAINER;
}

// Every step a container runs, nested containers included, in sequence order. Triggers and
// conditions of a container reach exactly these steps.
export function leafSteps(container) {
  const result = [];
  const walk = (items) => {
    for (const item of items ?? []) {
      if (isFlowContainer(item)) walk(item.Items);
      else result.push(item);
    }
  };
  walk(container?.Items);
  return result;
}

export function hasRunningDescendant(container) {
  const walk = (items) =>
    (items ?? []).some(
      (item) =>
        item?.Status === 'RUNNING' ||
        (item?.Triggers ?? []).some((t) => t?.Status === 'RUNNING') ||
        (isFlowContainer(item) && walk(item.Items))
    );
  return container?.Status === 'RUNNING' || walk(container?.Items);
}

// The containers from an area down to the one with `id`, both ends included; null if `id`
// is not a container in the tree (any more).
export function findChain(areas, id) {
  if (id == null) return null;
  const walk = (items, chain) => {
    for (const item of items ?? []) {
      if (!isFlowContainer(item)) continue;
      const next = [...chain, item];
      if (item.Id === id) return next;
      const found = walk(item.Items, next);
      if (found) return found;
    }
    return null;
  };
  return walk(areas, []);
}

function block(container, depth, inlineDepth, phase) {
  return {
    kind: 'container',
    id: container.Id,
    item: container,
    name: container.Name ?? '',
    phase,
    parallel: isParallelContainer(container),
    triggers: container.Triggers ?? [],
    conditions: container.Conditions ?? [],
    children: buildNodes(container.Items, depth + 1, inlineDepth),
  };
}

/**
 * Nodes for the items of one container. Containers at a depth up to `inlineDepth` open in
 * place; deeper ones become cards the user steps into. Depth counts from the level shown:
 * the area (or the focused container) is 0, its children 1.
 */
export function buildNodes(items, depth, inlineDepth) {
  return (items ?? []).map((item) => {
    if (!isFlowContainer(item)) return { kind: 'item', id: item.Id, item };
    if (depth <= inlineDepth) return block(item, depth, inlineDepth, false);
    return {
      kind: 'card',
      id: item.Id,
      item,
      name: item.Name ?? '',
      parallel: isParallelContainer(item),
      stepCount: leafSteps(item).length,
      triggerCount: (item.Triggers ?? []).length,
      conditionCount: (item.Conditions ?? []).length,
      running: hasRunningDescendant(item),
    };
  });
}

/**
 * The whole level the flow view shows.
 *
 * Without `focusId` (or when that container is gone, e.g. after another sequence was loaded)
 * it is the root: one phase block per area. With it, the focused container is the only block,
 * `breadcrumb` leads back up and `inheritedTriggers` holds the triggers of every container
 * around it, each with the id of the container it belongs to - they reach its steps as well. Global triggers apply on every level.
 */
export function buildFlowModel(data, { focusId = null, inlineDepth = 1 } = {}) {
  const globalTriggers = data?.[0]?.GlobalTriggers ?? [];
  const areas = (data ?? []).slice(1);
  const chain = findChain(areas, focusId);
  if (!chain) {
    return {
      focused: false,
      globalTriggers,
      breadcrumb: [],
      inheritedTriggers: [],
      blocks: areas.map((area) => block(area, 0, inlineDepth, true)),
    };
  }
  const target = chain.at(-1);
  return {
    focused: true,
    globalTriggers,
    breadcrumb: chain.map((c) => ({ id: c.Id, name: c.Name ?? '' })),
    inheritedTriggers: chain
      .slice(0, -1)
      .flatMap((c) => (c.Triggers ?? []).map((trigger) => ({ trigger, ownerId: c.Id }))),
    blocks: [block(target, 0, inlineDepth, false)],
  };
}

// The step the sequencer executes right now, the innermost one if several report RUNNING.
export function runningStep(data) {
  for (const area of (data ?? []).slice(1)) {
    const step = leafSteps(area).find((item) => item?.Status === 'RUNNING');
    if (step) return step;
  }
  return null;
}

// Every step of the sequence - what a global trigger reaches.
export function allSteps(data) {
  return (data ?? []).slice(1).flatMap((area) => leafSteps(area));
}

// The name a trigger chip shows: the item's Name, else its type name split into words, as the
// full editor does ("AutofocusAfterTimeTrigger" reads "Autofocus After Time Trigger").
export function entityName(item) {
  if (item?.Name) return item.Name;
  const short = item?.FullTypeName?.split('.')?.at(-1) ?? '';
  return short.replace(/([A-Z])/g, ' $1').trim();
}

// ---------------------------------------------------------------------------------------------
// Editing in the flow: where an insert lands, what a step can move to, which entity an edit
// created. The plugin's positioning rules (sequence/add and sequence/move): a sibling target
// with insertAfter true/false places after/before it; a container target without insertAfter
// places inside the container, at position 0.

export const TARGET_SCHEDULER_CONTAINER =
  'NINA.Plugin.TargetScheduler.Sequencer.TargetSchedulerContainer';

// Target Scheduler fills its container with the planned instructions itself at runtime, so no
// step is added or moved into it. Its triggers and conditions stay user-defined.
export function canReceiveItems(container) {
  return isFlowContainer(container) && container.FullTypeName !== TARGET_SCHEDULER_CONTAINER;
}

const LIST_KEYS = ['Items', 'Triggers', 'Conditions', 'GlobalTriggers'];

/**
 * Where `id` sits in the tree: the list holding it, its index there, the owner of that list and
 * which of the owner's lists it is ('Items', 'Triggers', 'Conditions', 'GlobalTriggers').
 * null if the id is not in the tree.
 */
export function locateEntity(data, id) {
  if (id == null) return null;
  const walk = (owner) => {
    for (const listKey of LIST_KEYS) {
      const list = owner?.[listKey];
      if (!Array.isArray(list)) continue;
      const index = list.findIndex((entry) => entry?.Id === id);
      if (index >= 0) return { list, index, owner, listKey };
      for (const entry of list) {
        const found = walk(entry);
        if (found) return found;
      }
    }
    return null;
  };
  for (const root of data ?? []) {
    if (root?.Id === id) return null; // the root and the areas are no entity of their own
    const found = walk(root);
    if (found) return found;
  }
  return null;
}

// What a tap on this entity selects: the kind the detail panel and the actions work with.
export function flowKindOf(location) {
  switch (location?.listKey) {
    case 'GlobalTriggers':
      return 'global';
    case 'Triggers':
      return 'trigger';
    case 'Conditions':
      return 'condition';
    case 'Items':
      return isFlowContainer(location.list[location.index]) ? 'container' : 'step';
    default:
      return null;
  }
}

// The area containers (Start, Targets, End) hold the flow but are no entity the user edits.
export function isArea(data, id) {
  return (data ?? []).slice(1).some((area) => area?.Id === id);
}

/**
 * The position for an insert at `position` (0..list.length) of `list`, owned by `ownerId`.
 * 0 goes before the first entry, everything else after the entry before it, and an empty list
 * into its owner.
 */
export function insertPoint(list, ownerId, position) {
  const entries = list ?? [];
  if (!entries.length) return { targetId: ownerId, insertAfter: null };
  if (position <= 0) return { targetId: entries[0].Id, insertAfter: false };
  const before = entries[Math.min(position, entries.length) - 1];
  return { targetId: before.Id, insertAfter: true };
}

/**
 * The moves "up" and "down" for `id` within its own list, each as the { targetId, insertAfter }
 * sequence/move expects, or null where the list ends. Global triggers do not move: the full
 * editor offers no order for them either.
 */
export function stepMoves(data, id) {
  const location = locateEntity(data, id);
  if (!location || location.listKey === 'GlobalTriggers') return { up: null, down: null };
  const { list, index } = location;
  return {
    up: index > 0 ? { targetId: list[index - 1].Id, insertAfter: false } : null,
    down: index < list.length - 1 ? { targetId: list[index + 1].Id, insertAfter: true } : null,
  };
}

/**
 * The containers a step or container `id` can move into, in sequence order, each with the path
 * of names that leads to it and the position that appends it there. Left out: the container
 * the entity is in already, the entity itself with everything inside it, and containers that
 * take no steps. Only for entries of an Items list; triggers and conditions stay in their list.
 */
export function moveTargets(data, id) {
  const location = locateEntity(data, id);
  if (!location || location.listKey !== 'Items') return [];
  const result = [];
  const walk = (container, path) => {
    if (container.Id === id) return;
    const names = [...path, container.Name ?? ''];
    if (container.Id !== location.owner.Id && canReceiveItems(container)) {
      const last = container.Items.at(-1);
      result.push({
        id: container.Id,
        name: container.Name ?? '',
        path: names,
        position: last
          ? { targetId: last.Id, insertAfter: true }
          : { targetId: container.Id, insertAfter: null },
      });
    }
    for (const item of container.Items ?? []) {
      if (isFlowContainer(item)) walk(item, names);
    }
  };
  for (const area of (data ?? []).slice(1)) walk(area, []);
  return result;
}

// Every Id in the tree, to tell afterwards which entity an add or a duplicate created.
export function collectIds(data) {
  const ids = new Set();
  const walk = (entries) => {
    for (const entry of entries ?? []) {
      if (entry?.Id) ids.add(entry.Id);
      for (const key of LIST_KEYS) walk(entry?.[key]);
    }
  };
  walk(data);
  return ids;
}

/**
 * The entity an edit created: the first one, in tree order, whose Id was not in `knownIds`,
 * with its kind and owner - or null. The children a new container brings along come after it
 * in tree order, so the container itself is the one found.
 */
export function findCreated(data, knownIds) {
  let found = null;
  const walk = (owner) => {
    for (const listKey of LIST_KEYS) {
      const list = owner?.[listKey];
      if (!Array.isArray(list)) continue;
      for (let index = 0; index < list.length && !found; index++) {
        const entry = list[index];
        if (entry?.Id && !knownIds.has(entry.Id)) {
          const location = { list, index, owner, listKey };
          found = { entity: entry, kind: flowKindOf(location), ownerId: owner.Id };
          return;
        }
        walk(entry);
      }
      if (found) return;
    }
  };
  for (const root of data ?? []) {
    if (found) break;
    walk(root);
  }
  return found;
}

// Whether the level the model shows draws `id` as a node, block or condition - not hidden in a
// card. After a move the view opens the level that shows the moved entity again.
export function isShown(model, id) {
  const inNodes = (nodes) =>
    (nodes ?? []).some(
      (node) =>
        (node.kind !== 'card' && node.id === id) || (node.kind === 'container' && inBlock(node))
    );
  const inBlock = (block) =>
    block.triggers.some((t) => t.Id === id) ||
    block.conditions.some((c) => c.Id === id) ||
    inNodes(block.children);
  return (
    model.globalTriggers.some((t) => t.Id === id) ||
    model.blocks.some((block) => block.id === id || inBlock(block))
  );
}
