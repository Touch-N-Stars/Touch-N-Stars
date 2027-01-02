// The values the ruler of the capture page stops at. `level` says how tall the mark is; the tallest
// ones (2) carry their number.
const EXPOSURES = [
  0.001, 0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 3, 4, 5, 8, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240,
  300, 480, 600, 900, 1200, 1800,
];
const GAIN_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const MAX_GAIN_STOPS = 600;

// A value set elsewhere or typed in gets a stop of its own, so the ruler can stand on it.
function withValue(stops, value) {
  if (!Number.isFinite(value) || stops.some((stop) => stop.value === value)) return stops;
  return [...stops, { value, level: 1 }].sort((a, b) => a.value - b.value);
}

/** @param {number} [extra] a value that has to be among the stops */
export function exposureStops(extra) {
  const stops = EXPOSURES.map((value) => ({ value, level: 2 }));
  return withValue(stops, extra > 0 ? extra : undefined);
}

/**
 * Cameras with fixed gains (ISO of a DSLR) report them as a list, the others a range.
 * @param {{ list?: number[], min?: number, max?: number, extra?: number }} camera
 */
export function gainStops({ list = [], min, max, extra }) {
  if (list.length > 0) {
    const stops = [...list].sort((a, b) => a - b).map((value) => ({ value, level: 2 }));
    return withValue(stops, extra);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return withValue([], extra);
  const step =
    GAIN_STEPS.find((size) => (max - min) / size <= MAX_GAIN_STOPS) ??
    Math.ceil((max - min) / MAX_GAIN_STOPS);
  const stops = [];
  const add = (value) => {
    const level = value % (step * 10) === 0 ? 2 : value % (step * 5) === 0 ? 1 : 0;
    stops.push({ value, level });
  };
  if (min % step !== 0) add(min);
  for (let value = Math.ceil(min / step) * step; value <= max; value += step) add(value);
  if (max % step !== 0) add(max);
  return withValue(stops, extra);
}
