// The guide RMS in the unit the guider is set to, as text without the unit.
// `axis`: 'RA', 'Dec' or 'Total'. Returns null while there is no value.
export function guideRms({ guiderInfo, profileInfo }, axis) {
  const rms = guiderInfo?.RMSError?.[axis];
  const inArcseconds = profileInfo?.GuiderSettings?.PHD2GuiderScale === 'ARCSECONDS';
  const value = Number((inArcseconds ? rms?.Arcseconds : rms?.Pixel) ?? NaN);
  return Number.isFinite(value) ? { text: value.toFixed(2), inArcseconds } : null;
}
