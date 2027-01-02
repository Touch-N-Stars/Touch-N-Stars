// The filters of the profile, as their settings show them. No Vue, no stores.

/**
 * The filters in the order of the wheel. `index` is the place in the profile, which the backend
 * takes for changing and removing one; it need not follow the positions.
 */
export const filterEntries = (filters) =>
  (Array.isArray(filters) ? filters : [])
    .map((filter, index) => ({ filter, index }))
    .sort((a, b) => a.filter.Position - b.filter.Position);

/** An offset with its sign: "+12", "−35", "0". */
export function formatOffset(offset) {
  const value = Number(offset) || 0;
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${Math.abs(value)}`;
}

/** Whether a filter has an autofocus exposure of its own; N.I.N.A. stores -1 for "the general one". */
export const hasOwnExposure = (filter) => Number(filter?.AutoFocusExposureTime) >= 0;

/**
 * Keeps what filter names are made of in any language ("Ha 3.5nm", "O-III (7nm)"). Anything else,
 * such as slashes and quotes, would end up in file names.
 */
export const cleanFilterName = (name) => name.replace(/[^\p{L}\p{M}\p{N} _.,()+-]/gu, '');

// Everything that belongs to a filter and not to its slot. The binnings are missing on purpose:
// N.I.N.A. can share one binning object between filters, so writing into it could change others.
// Each minimum comes before its maximum, because N.I.N.A. raises a maximum below a new minimum.
const FLAT = 'FlatWizardFilterSettings';
const FILTER_FIELDS = [
  'Name',
  'FocusOffset',
  'AutoFocusExposureTime',
  'AutoFocusFilter',
  'AutoFocusGain',
  'AutoFocusOffset',
  `${FLAT}-FlatWizardMode`,
  `${FLAT}-HistogramMeanTarget`,
  `${FLAT}-HistogramTolerance`,
  `${FLAT}-MinFlatExposureTime`,
  `${FLAT}-MaxFlatExposureTime`,
  `${FLAT}-MinAbsoluteFlatDeviceBrightness`,
  `${FLAT}-MaxAbsoluteFlatDeviceBrightness`,
  `${FLAT}-Gain`,
  `${FLAT}-Offset`,
];

const read = (filter, field) => field.split('-').reduce((value, key) => value?.[key], filter);

/**
 * The profile writes that let two filters swap their slots. The slots themselves stay: the backend
 * reports a filter by its position but changes to it by its place in the list, so both must match.
 * @returns {{ path: string, value: any, previous: any }[]} only what differs
 */
export function swapWrites(filters, a, b) {
  return FILTER_FIELDS.flatMap((field) => {
    const [first, second] = [read(filters[a], field), read(filters[b], field)];
    if (first === second || first === undefined || second === undefined) return [];
    const path = (index) => `FilterWheelSettings-FilterWheelFilters-${index}-${field}`;
    return [
      { path: path(a), value: second, previous: first },
      { path: path(b), value: first, previous: second },
    ];
  });
}

/** Whether two filters use different binnings, which stay with the slot, see above. */
export function binningsDiffer(first, second) {
  const binnings = (filter) =>
    [filter?.AutoFocusBinning, filter?.[FLAT]?.Binning].map((mode) => `${mode?.X}x${mode?.Y}`);
  return binnings(first).join() !== binnings(second).join();
}

/** The slot of a filter after a and b have swapped theirs. */
export const swappedPosition = (position, a, b) => {
  if (position === a) return b;
  return position === b ? a : position;
};
