// What PINS is doing right now, from the messages of its progress hub (progressStore). One message
// per source with up to three status lines; the texts arrive ready-made in N.I.N.A.'s language.

/** Shortest time a step stays readable. Some steps last only a few hundredths of a second. */
export const MIN_STEP_MS = 1000;

/** The list takes in a source once it has run this long. Saving a picture is over long before. */
export const APPEAR_MS = 500;

function percentOf(progress, maxProgress) {
  // -1 means the step has no measurable progress
  if (!(progress >= 0) || !(maxProgress > 0)) return null;
  return Math.min(100, (progress / maxProgress) * 100);
}

/** The filled status lines of one source: [{ text, percent }], percent null without a bar. */
function linesOf(message) {
  return ['', '2', '3']
    .map((slot) => ({
      text: message[`status${slot}`]?.trim() ?? '',
      percent: percentOf(message[`progress${slot}`], message[`maxProgress${slot}`]),
    }))
    .filter((line) => line.text);
}

/** Everything that runs, in the order it started: [{ source, lines }] */
export function listActivities(progresses) {
  return Object.values(progresses)
    .map((message) => ({ source: message.source, lines: linesOf(message) }))
    .filter((activity) => activity.lines.length);
}

/**
 * The one activity for the status bar: the latest with a bar, else the latest.
 * @returns {{ source: string, text: string, percent: number|null, others: number }|null}
 */
export function pickActivity(activities) {
  const latestFirst = [...activities].reverse().map(({ source, lines }) => ({
    source,
    ...(lines.find((line) => line.percent !== null) ?? lines[0]),
  }));
  const picked = latestFirst.find((c) => c.percent !== null) ?? latestFirst[0];
  return picked ? { ...picked, others: latestFirst.length - 1 } : null;
}

// "Exposing 3 s / 6 s" and "Exposing 4 s / 6 s" are the same step
export function stepKey(source, text) {
  return `${source}|${text.replace(/[\d.,]+/g, '#')}`;
}

/**
 * Passes values on without flicker: a new step waits until the shown one was readable for
 * MIN_STEP_MS, steps that came and went meanwhile are skipped, and an end counts only when nothing
 * follows within that time. Changes within a step pass at once. With `appearMs`, what is over
 * sooner than that is never shown.
 */
export function createCalmValue({ keyOf, onChange, appearMs = 0 }) {
  let shown = null;
  let shownSince = 0;
  let waitingSince = null;
  let timer = null;

  function show(value) {
    if (!shown || !value || keyOf(shown) !== keyOf(value)) shownSince = Date.now();
    shown = value;
    waitingSince = null;
    onChange(value);
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
  }

  function waitFor(value) {
    if (!shown) {
      waitingSince ??= Date.now();
      return waitingSince + appearMs - Date.now();
    }
    if (!value) return MIN_STEP_MS;
    return keyOf(shown) === keyOf(value) ? 0 : shownSince + MIN_STEP_MS - Date.now();
  }

  function push(value) {
    stop();
    if (!shown && !value) {
      waitingSince = null;
      return;
    }
    const wait = waitFor(value);
    if (wait <= 0) show(value);
    else timer = setTimeout(() => show(value), wait);
  }

  return { push, stop };
}
