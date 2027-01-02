// What N.I.N.A.'s plate solving window says about a slew with centering, for the display. PINS sends
// the attempts as data, from Windows only the texts of the window are known.

/** N.I.N.A. gives up after so many corrections (CenteringSolver). */
export const MAX_CORRECTIONS = 10;

/** `00° 04' 12"` in arcseconds, null when there is none. */
export function arcsecondsOf(text) {
  const match = /(\d+)°\s*(\d+)'\s*(\d+)"/.exec(text ?? '');
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

// Written with a comma in some languages
function angleOf(text) {
  const angle = Number.parseFloat(String(text ?? '').replace(',', '.'));
  return Number.isFinite(angle) ? Math.round(angle) % 360 : null;
}

function toAttempt({ time, solved, distance, angle }) {
  return {
    time,
    solved,
    distance: solved ? arcsecondsOf(distance) : null,
    angle: solved ? angleOf(angle) : null,
  };
}

function attemptsFromPins(measurements) {
  return measurements.map((entry) =>
    toAttempt({
      time: entry.time,
      solved: entry.success,
      // "RA: 00:00:01; Dec: 00° 00' 13"; Distance: 00° 00' 15"; Bearing: 145° 24' 20""
      distance: /Distance:\s*([^;]+)/.exec(entry.errorDistance ?? '')?.[1],
      angle: entry.rotation,
    })
  );
}

// v3 delivers numbers, the same on NINA and PINS; null for what is not known
function attemptsFromV3(solves) {
  const known = (value) => (Number.isFinite(value) ? value : null);
  return solves.map(({ time, success, distance, rotation }) => ({
    time,
    solved: success,
    distance: success ? known(distance) : null,
    angle: success && known(rotation) !== null ? Math.round(rotation) % 360 : null,
  }));
}

const COLUMNS = 7;

// The window in the order of its texts: the details with their labels, the status when there is
// one, 7 table headers, then the attempts, newest first: time, RA, Dec, distance, RA error, Dec
// error, rotation. Read from the end, because the front varies. The words are in N.I.N.A.'s
// language; of the plugin's own summary, the error is the RA part only and the status may be a
// table header.
function readTexts(content) {
  const texts = [];
  while (typeof content[`Text${texts.length + 1}`] === 'string') {
    texts.push(content[`Text${texts.length + 1}`]);
  }
  const attempts = [];
  let end = texts.length;
  while (end >= 2 * COLUMNS && /^\d\d:\d\d:\d\d$/.test(texts[end - COLUMNS])) {
    const [time, ra, , distance, , , angle] = texts.slice(end - COLUMNS, end);
    attempts.push(toAttempt({ time, solved: /\d/.test(ra), distance, angle }));
    end -= COLUMNS;
  }
  // The details come in pairs, so an odd number of texts before the headers has a status
  const front = end - COLUMNS;
  return { attempts, status: front > 0 && front % 2 === 1 ? texts[front - 1] : '' };
}

/**
 * The attempts of the window, oldest first.
 * @returns {{ time: string, solved: boolean, distance: number|null, angle: number|null }[]}
 *   distance to the target in arcseconds; null when N.I.N.A. only wanted to know where it is
 */
export function centeringAttempts(dialog) {
  if (dialog?.v3) return attemptsFromV3(dialog.v3.plateSolving?.solves ?? []);
  const data = dialog?.slewAndCenter;
  if (data) return attemptsFromPins(data.measurements ?? []);
  return dialog?.Content ? readTexts(dialog.Content).attempts : [];
}

/** What N.I.N.A. does at the moment, in its language. */
export function centeringStatus(dialog) {
  if (dialog?.slewAndCenter) return dialog.slewAndCenter.status || '';
  return dialog?.Content ? readTexts(dialog.Content).status : '';
}

function failuresAtTheEnd(attempts) {
  const lastSolved = attempts.map((attempt) => attempt.solved).lastIndexOf(true);
  return attempts.length - 1 - lastSolved;
}

/**
 * @param {object} input
 * @param {object[]} input.attempts
 * @param {number} input.tolerance  allowed distance in arcseconds
 * @param {number} input.maxTries   pictures in a row that may fail
 * @param {'ok'|'failed'|'cancelled'|null} input.ended  as far as known from elsewhere
 * @param {boolean} input.resting   nothing has moved or happened for a while
 * @returns {'running'|'done'|'solved'|'failed'|'cancelled'}  solved: the position was wanted, no target
 */
export function centeringPhase({ attempts, tolerance, maxTries, ended, resting }) {
  const last = attempts.slice(-1)[0];
  if (ended === 'ok') return 'done';
  if (last?.distance != null && last.distance <= tolerance) return 'done';
  if (ended) return ended;
  if (maxTries > 0 && failuresAtTheEnd(attempts) >= maxTries) return 'failed';
  if (attempts.filter((attempt) => attempt.distance !== null).length >= MAX_CORRECTIONS) {
    return 'failed';
  }
  return last?.solved && last.distance === null && resting ? 'solved' : 'running';
}

/**
 * How long the bar of a distance is, 0 to 1. Logarithmic: the first attempt may be degrees off, the
 * last one seconds, and both have to be seen next to the tolerance.
 */
export function barLength(distance, { tolerance, largest }) {
  const shortest = tolerance / 30;
  const longest = Math.max(largest, tolerance * 4);
  const share = Math.log(distance / shortest) / Math.log(longest / shortest);
  return Math.min(1, Math.max(0.02, share || 0));
}

const two = (value) => String(value).padStart(2, '0');

/** 15″, 4′ 12″, 1° 05′ */
export function formatDistance(arcseconds) {
  const seconds = Math.round(arcseconds);
  if (seconds < 60) return `${seconds}″`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return seconds % 60 ? `${minutes}′ ${two(seconds % 60)}″` : `${minutes}′`;
  return `${Math.floor(minutes / 60)}° ${two(minutes % 60)}′`;
}
