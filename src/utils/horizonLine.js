// Horizon profile helpers for Az/Alt charts.
//
// NINA's custom horizon is a list of azimuth/altitude points joined by straight lines and wrapped
// around north: between the last and the first point it interpolates across 360°.

/** Points sorted by azimuth, as horizonAltitudeAt expects them. */
export function sortHorizonPoints(points) {
  return [...(points ?? [])].sort((a, b) => a.az - b.az);
}

/**
 * Horizon altitude at an azimuth (degrees), linearly interpolated between the points and wrapped
 * around 0/360°. `sorted` must come from sortHorizonPoints; returns null for fewer than 2 points.
 */
export function horizonAltitudeAt(azimuth, sorted) {
  const n = sorted?.length ?? 0;
  if (n < 2) return null;
  const az = ((azimuth % 360) + 360) % 360;
  for (let i = 0; i < n - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (az >= a.az && az <= b.az) {
      const span = b.az - a.az;
      return span > 0 ? a.alt + ((az - a.az) / span) * (b.alt - a.alt) : a.alt;
    }
  }
  // Between the last point and the first one, across north
  const last = sorted[n - 1];
  const first = sorted[0];
  const span = first.az + 360 - last.az;
  const along = az >= last.az ? az - last.az : az + 360 - last.az;
  return span > 0 ? last.alt + (along / span) * (first.alt - last.alt) : last.alt;
}

/**
 * SVG path of the area below the horizon for azimuths azMin..azMax, sampled every `step` degrees.
 * toX/toY map azimuth/altitude to chart pixels and baseY is the chart's bottom edge.
 * Returns '' when there is no usable horizon.
 */
export function horizonAreaPath(points, { azMin, azMax, toX, toY, baseY, step = 1 }) {
  const sorted = sortHorizonPoints(points);
  if (sorted.length < 2 || !(azMax > azMin)) return '';
  const fmt = (v) => Number(v.toFixed(1));
  const at = (az) => `${fmt(toX(az))} ${fmt(toY(horizonAltitudeAt(az, sorted)))}`;
  let d = `M ${fmt(toX(azMin))} ${fmt(baseY)}`;
  for (let az = azMin; az < azMax; az += step) d += ` L ${at(az)}`;
  d += ` L ${at(azMax)} L ${fmt(toX(azMax))} ${fmt(baseY)} Z`;
  return d;
}
