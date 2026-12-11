// How a mount's own meridian limits fit NINA's meridian flip. A mount stops tracking at its
// meridian limit, so the limit has to lie past the latest moment NINA may flip, with a margin
// for an exposure still running then. NINA flips with a plain goto to the same target, so a
// mount that picks its pier side itself ("Best" on OnStepX) stays on its side until the limit.

export const FLIP_MARGIN_MINUTES = 5;
export const MINUTES_PER_DEGREE = 4;
// OnStepX stores meridian limits in 0.25° steps
export const MERIDIAN_LIMIT_STEP = 0.25;

const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// Smallest meridian limit in degrees that leaves the margin after the latest flip time,
// rounded up to the controller's steps.
export function suggestedMeridianLimit(flipSettings) {
  const minutes = toNumber(flipSettings?.MaxMinutesAfterMeridian) + FLIP_MARGIN_MINUTES;
  return Math.ceil(minutes / MINUTES_PER_DEGREE / MERIDIAN_LIMIT_STEP) * MERIDIAN_LIMIT_STEP;
}

// Whether the smaller of the two limits stops tracking before the flip has room to happen.
// With a pause before the meridian tracking is already off when the meridian is reached, so
// the limit cannot get in the way then. Non-numeric limits are not judged.
export function meridianLimitTooSmall(east, west, flipSettings) {
  if (typeof east !== 'number' || typeof west !== 'number') return false;
  if (!Number.isFinite(east) || !Number.isFinite(west)) return false;
  if (toNumber(flipSettings?.PauseTimeBeforeMeridian) > 0) return false;
  return Math.min(east, west) < suggestedMeridianLimit(flipSettings);
}

// Minutes the smaller limit allows past the meridian, for the warning text
export function meridianLimitMinutes(east, west) {
  return Math.min(east, west) * MINUTES_PER_DEGREE;
}

// "Best" keeps the current side on the flip goto while the target is still inside the
// meridian limit. The flip then only works if it starts later than the limit - the way a
// pause before the meridian with a limit of 0° does it. Unknown limits count as blocking.
export function pierSideBlocksFlip(preferredPierSide, east, west, flipSettings) {
  if (preferredPierSide !== 'Best') return false;
  if (!Number.isFinite(east) || !Number.isFinite(west)) return true;
  return meridianLimitMinutes(east, west) > toNumber(flipSettings?.MinutesAfterMeridian);
}
