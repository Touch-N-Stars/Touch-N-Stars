// The decisions behind the rotator page. No Vue, no stores.

const RANGE_SIZES = { QUARTER: 90, HALF: 180 };

/** An angle in [0, 360). */
export const normalizeAngle = (angle) => ((angle % 360) + 360) % 360;

/** "123.4°", or null for a value the device does not know (NaN, sent as text). */
export const formatAngle = (angle) => (Number.isFinite(angle) ? `${angle.toFixed(1)}°` : null);

/** The part of the circle the profile allows as { from, to }, or null for the whole one. */
export function allowedRange(settings) {
  const size = RANGE_SIZES[settings?.RangeType];
  if (!size) return null;
  const from = normalizeAngle(Number(settings.RangeStartMechanicalPosition) || 0);
  return { from, to: normalizeAngle(from + size) };
}

/**
 * Where N.I.N.A. really turns to: outside the allowed range it takes the position that shows the
 * same picture frame, a half or a quarter turn further (RotatorVM.GetTargetMechanicalPosition).
 */
export function mechanicalTarget(position, settings) {
  const target = normalizeAngle(position);
  const range = allowedRange(settings);
  if (!range) return target;
  const size = RANGE_SIZES[settings.RangeType];
  return normalizeAngle(range.from + (normalizeAngle(target - range.from) % size));
}

/** True when N.I.N.A. turns somewhere else than asked. */
export function isAdjusted(position, settings) {
  const distance = Math.abs(mechanicalTarget(position, settings) - normalizeAngle(position));
  return Math.min(distance, 360 - distance) > 0.1;
}
