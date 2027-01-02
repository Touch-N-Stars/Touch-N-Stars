// View model of the sequence flow view: the /sequence/current tree turned into blocks and step
// nodes, plus the helpers its detail panel and its edits need. Pure functions over the store's
// tree, so the rules (what a trigger reaches, where an insert lands) are testable without
// rendering.
//
// The tree as the store holds it: data[0] carries the GlobalTriggers, data[1..] are the areas
// (Start, Targets, End). Each area is a container like any other: Items, Triggers, Conditions.

import { isCompositeItem } from '@/utils/sequenceStatus';
import { collectDsoContainers } from '@/utils/sequenceTargets';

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

function block(container, depth, phase) {
  return {
    kind: 'container',
    id: container.Id,
    item: container,
    name: container.Name ?? '',
    phase,
    depth,
    parallel: isParallelContainer(container),
    triggers: container.Triggers ?? [],
    conditions: container.Conditions ?? [],
    children: buildNodes(container.Items, depth + 1),
  };
}

/**
 * Nodes for the items of one container, every nested container in place. What the user folded
 * (utils/sequenceFolds.js) is left out by the view, not here. `depth` is the nesting of these items: the
 * children of an area are 1. The view draws deeper blocks slimmer so they fit a phone.
 */
export function buildNodes(items, depth) {
  return (items ?? []).map((item) =>
    isFlowContainer(item) ? block(item, depth, false) : { kind: 'item', id: item.Id, item }
  );
}

// The whole flow: one phase block per area (Start, Targets, End) and the global triggers.
export function buildFlowModel(data) {
  return {
    globalTriggers: data?.[0]?.GlobalTriggers ?? [],
    blocks: (data ?? []).slice(1).map((area) => block(area, 0, true)),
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

// The target being worked on: the DSO container the running step sits in.
export function runningTarget(data) {
  return collectDsoContainers(data).find((target) => hasRunningDescendant(target)) ?? null;
}

const MIN_VISIBLE_PX = 48;

/**
 * Where an element lies when it is not in sight: 'up', 'down', or null when it can be seen.
 * `area` is what fixed bars leave free. Something tall counts as seen once a row of it shows.
 */
export function outOfSight(rect, area) {
  const visible = Math.min(rect.bottom, area.bottom) - Math.max(rect.top, area.top);
  if (visible >= Math.min(rect.height, MIN_VISIBLE_PX)) return null;
  return rect.top < area.top ? 'up' : 'down';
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
