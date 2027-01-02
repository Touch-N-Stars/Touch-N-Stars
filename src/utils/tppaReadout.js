// What the polar alignment page shows of a measurement. Pure helpers, no Vue, no stores.

/** Below this the alignment is good, in degrees (one arc minute) */
const GOOD_DEG = 1 / 60;

/**
 * -0.1558 degrees become "9′ 21″": read from the tripod every character counts, and which way to
 * turn is said by the arrow, not by the sign.
 */
export function readoutValue(degrees) {
  if (!Number.isFinite(degrees)) return '';
  const total = Math.round(Math.abs(degrees) * 3600);
  const [whole, minutes, seconds] = [
    Math.floor(total / 3600),
    Math.floor(total / 60) % 60,
    total % 60,
  ];
  const two = (value) => String(value).padStart(2, '0');
  if (whole) return `${whole}° ${two(minutes)}′ ${two(seconds)}″`;
  return minutes ? `${minutes}′ ${two(seconds)}″` : `${seconds}″`;
}

/** Which way to turn the two knobs. In the south one looks at the other pole: both turn around. */
export function correction({ azimuthDeg, altitudeDeg }, southern = false) {
  const left = azimuthDeg > 0;
  return {
    altitude: altitudeDeg < 0 !== southern ? 'up' : 'down',
    azimuth: left ? 'left' : 'right',
    azimuthLabel: left !== southern ? 'west' : 'east',
  };
}

export const isGoodError = (totalDeg) => totalDeg < GOOD_DEG;
