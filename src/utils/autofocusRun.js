// State of an autofocus run for the display, put together from what the backend offers:
// Hocus Focus' live run (PINS only) or N.I.N.A.'s events, the plugin's info and the log.

import { secondsOf } from './autofocusReport';

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Which point is measured, and how many there will be: the profile's steps on both sides of the
 * focus plus the one in it. N.I.N.A. measures on beyond that when the focus is off the starting
 * position. Every point lies outside of those before it, so a focuser that stands between them has
 * gone to the found position.
 */
function progressOf(points, offsetSteps, position) {
  const expected = 2 * (offsetSteps || 4) + 1;
  const positions = points.map((point) => point.position);
  const outside = position < Math.min(...positions) || position > Math.max(...positions);
  const inside = position > Math.min(...positions) && position < Math.max(...positions);
  if (points.length >= expected - 1 && isNumber(position) && inside) {
    return { step: 'check', total: points.length };
  }
  if (points.length < expected) return { step: 'point', total: expected };
  return isNumber(position) && outside
    ? { step: 'point', total: points.length + 1 }
    : { step: 'check', total: points.length };
}

/**
 * @param {object} input
 * @param {object|null} input.hfRun  last response of /hocusfocus/autofocus/last-run of this run
 * @param {object[]} input.events    AUTOFOCUS-POINT-ADDED events of this run
 * @param {'complete'|'failed'|null} input.finish  how this run ended, as far as known without Hocus Focus
 * @param {number} input.offsetSteps points per side from the profile
 * @param {number|null} input.position  where the focuser stands
 * @param {number|null} input.lastHfr   newest value, which may be known before its point
 * @returns {{ phase: 'running'|'done'|'failed', points: {position: number, hfr: number}[],
 *   total: number, step: 'start'|'point'|'check', best: number|null }}
 */
export function describeAutofocusRun({
  hfRun,
  events = [],
  finish = null,
  offsetSteps,
  position,
  lastHfr,
}) {
  // A point without stars has HFR 0 and counts as measured, but not as a value
  const points = (hfRun?.Points ?? events)
    .filter((point) => isNumber(point.Position) && isNumber(point.HFR))
    .map((point) => ({ position: point.Position, hfr: point.HFR }));

  let phase = 'running';
  if (hfRun) {
    if (!hfRun.InProgress) {
      phase = finish !== 'failed' && isNumber(hfRun.FinalFocuserPosition) ? 'done' : 'failed';
    }
  } else if (finish) {
    phase = finish === 'failed' ? 'failed' : 'done';
  }

  let { step, total } = progressOf(points, offsetSteps, position);
  // Hocus Focus first measures where the focuser stands, which is not a point of the curve
  if (hfRun?.InProgress && !points.length && !hfRun.InitialHFR) step = 'start';

  const values = [...points.map((point) => point.hfr), lastHfr].filter((hfr) => hfr > 0);
  return { phase, points, total, step, best: values.length ? Math.min(...values) : null };
}

const ZONE = /(Z|[+-]\d\d:\d\d)$/;

/**
 * When the last run known from the events ended, in ms, or null while it is going on. A run that
 * fails or is cancelled has no AUTOFOCUS-FINISHED, only its line in the log. That one carries N.I.N.A.'s
 * local time without the zone, which the events have. Over v3 the start is in UTC, which says nothing
 * about that zone, and every end is known without the log.
 */
export function endOfLastRun({ startTime, finishTime, finishLogTime }) {
  if (finishTime) return new Date(finishTime).getTime();
  if (!startTime || !finishLogTime || startTime.endsWith('Z')) return null;
  const zone = ZONE.test(finishLogTime) ? '' : (ZONE.exec(startTime)?.[1] ?? '');
  const end = new Date(finishLogTime + zone).getTime();
  return end >= new Date(startTime).getTime() ? end : null;
}

const RESTORED = /restoring the focuser position to (\d+)/;

/** N.I.N.A.'s last line after a failure: "... so restoring the focuser position to 25000". */
export function restoredPosition(text) {
  const match = RESTORED.exec(text ?? '');
  return match ? Number(match[1]) : null;
}

/** The result of a finished run from Hocus Focus' run or N.I.N.A.'s last report. */
export function autofocusResult(hfRun, report) {
  const result = hfRun
    ? {
        position: hfRun.FinalFocuserPosition,
        hfr: hfRun.FinalHFR ?? hfRun.EstimatedFinalHFR,
        before: hfRun.InitialFocuserPosition,
        seconds: hfRun.DurationSeconds,
      }
    : {
        position: report?.CalculatedFocusPoint?.Position,
        hfr: report?.CalculatedFocusPoint?.Value,
        before: report?.InitialFocusPoint?.Position,
        seconds: secondsOf(report?.Duration),
      };
  if (!isNumber(result.position)) return null;
  const position = Math.round(result.position);
  const before = isNumber(result.before) ? Math.round(result.before) : null;
  return {
    position,
    hfr: isNumber(result.hfr) && result.hfr > 0 ? result.hfr : null,
    before,
    change: before === null ? null : position - before,
    seconds: isNumber(result.seconds) ? result.seconds : null,
  };
}
