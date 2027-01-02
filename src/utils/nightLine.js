// The night as a line from dusk to dawn: where it stands now, what was imaged and what is planned.
// Pure functions.
import { darkFrom, darkUntil, defaultDarkness } from '@/utils/planLimits';
import { getSunAltitudeDeg } from '@/utils/astronomy';

const STEP_MS = 5 * 60000;
const DAY_MS = 24 * 3600000;

/** When the darkness that holds at nowMs began, to five minutes. */
function darkSince(nowMs, sunAltDeg, site) {
  let t = nowMs;
  while (
    t > nowMs - DAY_MS &&
    getSunAltitudeDeg(new Date(t - STEP_MS), site.lat, site.lon) <= sunAltDeg
  ) {
    t -= STEP_MS;
  }
  return t;
}

/**
 * The running night, or the next one during the day.
 * @returns {{ duskMs: number, dawnMs: number, isDark: boolean } | null} null without a location,
 *   and where it does not get dark or not light again
 */
export function nightSpan(nowMs, site) {
  const sunAlt = site && defaultDarkness(nowMs, site);
  if (typeof sunAlt !== 'number') return null;
  const from = darkFrom(nowMs, sunAlt, site);
  if (from === null) return null;
  const dawnMs = darkUntil(from, sunAlt, site);
  if (dawnMs === null) return null;
  const isDark = from === nowMs;
  return { duskMs: isDark ? darkSince(nowMs, sunAlt, site) : from, dawnMs, isDark };
}

/**
 * The parts of the line in percent of its length. It begins with the night, or now if the rig
 * already works before dusk.
 * @param {{ duskMs: number, dawnMs: number }} span nightSpan()
 * @param {{ nowMs: number, firstMs?: number|null, endMs?: number|null }} times firstMs: the first
 *   picture; endMs: when the sequence is through, null when it does not tell
 */
export function nightLine(span, { nowMs, firstMs = null, endMs = null }) {
  const startMs = Math.min(span.duskMs, nowMs);
  const percent = (ms) =>
    Math.min(Math.max(((ms - startMs) / (span.dawnMs - startMs)) * 100, 0), 100);
  const now = percent(nowMs);
  return {
    startMs,
    now,
    done: firstMs !== null && firstMs < nowMs ? { from: percent(firstMs), to: now } : null,
    planned: endMs !== null && endMs > nowMs ? { from: now, to: percent(endMs) } : null,
  };
}
