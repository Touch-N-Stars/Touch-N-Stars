// The measurement of the filter offsets (plugin server, /api/filter-offset). No Vue, no stores.

/** Running, or finished with a result nobody has accepted or discarded yet. */
export const isMeasurementActive = (status) =>
  status?.State === 'Running' || status?.State === 'PendingResult';

/** How much of a run is through, 0 to 100. The filter being measured does not count yet. */
export function measurementPercent({ CurrentLoop, TotalLoops, CurrentFilterIndex, TotalFilters }) {
  const total = TotalLoops * TotalFilters;
  if (!total) return 0;
  const done = (CurrentLoop - 1) * TotalFilters + CurrentFilterIndex - 1;
  return Math.round((Math.min(Math.max(done, 0), total) / total) * 100);
}

/**
 * The offsets as they will be written: a mirror of the plugin's BuildOffsetTable. The two must
 * agree, or the page shows other numbers than those that reach the profile.
 *
 * Every filter of the profile appears, relative to the one chosen for autofocus, which gets 0. Only
 * the distance between filters moves the focuser, so the zero point is free. A filter that was not
 * measured keeps its distance to the base filter; only differences of the old offsets are used.
 * @param {object[]} filters of the profile
 * @param {number|null} referencePosition the autofocus filter, null for the base filter of the run
 */
export function offsetTable(filters, result, referencePosition) {
  const measured = result?.NewOffsets ?? [];
  if (!measured.length) return [];
  const [base] = measured;
  const baseBefore =
    result.OldOffsets?.find(({ Position }) => Position === base.Position)?.FocusOffset ?? 0;

  const table = filters.map((filter) => {
    const entry = measured.find(({ Position }) => Position === filter.Position);
    return {
      Position: filter.Position,
      Name: filter.Name,
      before: filter.FocusOffset,
      FocusOffset: entry?.FocusOffset ?? base.FocusOffset + (filter.FocusOffset - baseBefore),
      // Older plugins send no flag
      measured: Boolean(entry) && entry.Measured !== false,
    };
  });
  const at = (position) => table.find(({ Position }) => Position === position);
  const zero = (at(referencePosition) ?? at(base.Position) ?? table[0])?.FocusOffset ?? 0;
  return table.map((row) => ({ ...row, FocusOffset: row.FocusOffset - zero }));
}
