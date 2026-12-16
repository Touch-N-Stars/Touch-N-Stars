// Which containers of the sequence are folded, shared by the full view and the flow view and
// remembered on this device.
//
// The plugin hands out new Ids whenever a sequence is loaded, and starts again at id_1 after a
// restart of N.I.N.A. So an Id only identifies a container while the same sequence stays open:
// within that time the state hangs on the Id and survives a move or a new name. What is saved is
// the position in the tree, built from the names: "area2/M31#0/LRGB#0".

import { TARGET_SCHEDULER_CONTAINER, isFlowContainer } from '@/utils/sequenceFlow';

// The global triggers are a section, not a container, so they have no Id of their own here.
export const GLOBAL_FOLD_ID = 'global';

// Positions of other sequences are kept for when they are loaded again; the oldest go first.
const MAX_SAVED = 500;

// Containers that can hold many generated children start folded.
const FOLDED_BY_DEFAULT = new Set([TARGET_SCHEDULER_CONTAINER]);

// Everything that can be folded: Id -> { key, byDefault }.
function collectFoldable(data) {
  const result = new Map([[GLOBAL_FOLD_ID, { key: GLOBAL_FOLD_ID, byDefault: false }]]);
  const walk = (items, path) => {
    const seen = new Map();
    for (const item of items ?? []) {
      if (!isFlowContainer(item)) continue;
      // Siblings with the same name are told apart by their order.
      const name = item.Name ?? '';
      const nth = seen.get(name) ?? 0;
      seen.set(name, nth + 1);
      const key = `${path}/${name}#${nth}`;
      if (item.Id)
        result.set(item.Id, { key, byDefault: FOLDED_BY_DEFAULT.has(item.FullTypeName) });
      walk(item.Items, key);
    }
  };
  (data ?? []).slice(1).forEach((area, idx) => {
    const key = `area${idx + 1}`;
    if (area?.Id) result.set(area.Id, { key, byDefault: false });
    walk(area?.Items, key);
  });
  return result;
}

/**
 * Brings the fold state in line with a tree that was loaded or a container that was toggled.
 *
 * `previous` is the last result, or null when its Ids may belong to other containers by now
 * (polling was stopped, N.I.N.A. may have restarted). `saved` maps positions to folded true/false and
 * only holds what differs from the default.
 *
 * Returns { scope, folded, keys, saved }: folded maps Id -> boolean, keys Id -> position.
 */
export function syncFolds(data, previous, saved) {
  const scope = data?.[0]?.Id ?? data?.[1]?.Id ?? null;
  const sameSequence = !!previous && previous.scope === scope;
  const nextSaved = { ...saved };
  // Positions shift with every move, rename or removal, so those of this sequence are written
  // anew. Another sequence leaves its own behind.
  if (sameSequence) for (const key of Object.values(previous.keys)) delete nextSaved[key];

  const folded = {};
  const keys = {};
  for (const [id, { key, byDefault }] of collectFoldable(data)) {
    // Within the same sequence an unknown Id is a new container. It must not take over the
    // state saved for the one that had its position before.
    const state = sameSequence ? previous.folded[id] : saved?.[key];
    folded[id] = state ?? byDefault;
    keys[id] = key;
    delete nextSaved[key];
    if (folded[id] !== byDefault) nextSaved[key] = folded[id];
  }

  const entries = Object.entries(nextSaved);
  return {
    scope,
    folded,
    keys,
    saved: entries.length > MAX_SAVED ? Object.fromEntries(entries.slice(-MAX_SAVED)) : nextSaved,
  };
}
