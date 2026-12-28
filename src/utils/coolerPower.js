/**
 * The cooler power in whole percent, or null when the camera does not report it: N.I.N.A. then
 * says -1 or NaN.
 */
export function coolerPowerPercent(power) {
  if (power === null || power === undefined || power === '') return null;
  const value = Number(power);
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}
