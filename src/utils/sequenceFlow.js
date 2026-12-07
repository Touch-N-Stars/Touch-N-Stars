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
