// The type lists of /sequence/item-types, /trigger-types and /condition-types as the add
// pickers show them: filtered by a search and grouped by category. Shared by the full editor's
// AddTypeButton and the flow view's type picker.

// Types without a category end up in this group.
export const OTHER_CATEGORY = 'Sonstige';

export function filterTypes(types, query) {
  const q = (query ?? '').trim().toLowerCase();
  const list = types ?? [];
  if (!q) return list;
  return list.filter(
    (type) => type.Name?.toLowerCase().includes(q) || type.Category?.toLowerCase().includes(q)
  );
}

// { [category]: types[] } in the order the categories first appear.
export function groupTypes(types) {
  const groups = {};
  for (const type of types ?? []) {
    const category = type.Category ?? OTHER_CATEGORY;
    if (!groups[category]) groups[category] = [];
    groups[category].push(type);
  }
  return groups;
}
