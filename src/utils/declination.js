// A declination in degrees, minutes and seconds, as NINA's input coordinates have it. The degrees
// carry the sign, also as -0: without it everything between 0 and -1 degrees became positive.

const isNegative = (degrees) => degrees < 0 || Object.is(degrees, -0);

/** The degrees of NINA's input coordinates with their sign, -0 included. */
export function signedDecDegrees({ NegativeDec, DecDegrees } = {}) {
  const degrees = Math.abs(DecDegrees ?? 0);
  return NegativeDec || DecDegrees < 0 ? -degrees : degrees;
}

/**
 * @param {number} degrees with the sign of the whole angle, so -0 is not 0
 * @returns {[number, object]} the angle in degrees and its parts as NINA's input coordinates
 */
export function fromDecParts(degrees, minutes, seconds) {
  const NegativeDec = isNegative(Number(degrees));
  const parts = {
    NegativeDec,
    DecDegrees: Math.abs(Number(degrees)),
    DecMinutes: Number(minutes),
    DecSeconds: Number(seconds),
  };
  const angle = parts.DecDegrees + parts.DecMinutes / 60 + parts.DecSeconds / 3600;
  return [NegativeDec ? -angle : angle, parts];
}
