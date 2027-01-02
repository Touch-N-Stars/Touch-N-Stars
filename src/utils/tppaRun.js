// What the polar alignment does, read from the messages of the TPPA plugin. Pure helpers, no Vue,
// no stores. The plugin never says which of the three points it is at, so that is counted here.
import { tppaStatusKey } from './tppaStatus.js';

const ARCMIN = 60;
/** The rim of the target, in arc minutes. Whatever is further off sits on the rim. */
const RIM = 120;
/** The rings of the target, in arc minutes. The innermost is the goal. */
export const TARGET_RINGS = [1, 5, 15, 60];
/** With both axes below this the total is below one arc minute, in degrees */
export const AXIS_GOOD_DEG = 1 / 60 / Math.SQRT2;

const TURN = /^Move mount along RA axis!\s*([\d.,]+)\s*°\s*\/\s*([\d.,]+)\s*°/;
const MOVES = ['nextPoint', 'turnAxis'];
const RETRIES = ['captureRetry', 'solveRetry'];

/** @param {boolean} fromStart false when the run was going on before the app listened */
export function newTppaRun(fromStart = true) {
  return {
    point: fromStart ? 1 : null,
    step: null,
    // By hand: how far the axis has been turned and how far it has to be, in degrees
    turned: null,
    turnTarget: null,
    progress: null,
    // Good pictures since the axis moved last
    pictures: 0,
    retrying: false,
  };
}

const number = (text) => Number(text.replace(',', '.'));

/**
 * The run after a status line of the plugin.
 * @param {boolean} blind no mount connected: TPPA then learns from pictures how far the axis has
 *   been turned, one after each piece, and does not say when it is far enough
 */
export function nextTppaRun(run, { Status: status, Progress: progress }, blind = false) {
  const step = tppaStatusKey(status);
  if (!step) return run;

  const next = {
    ...run,
    step,
    progress: Number.isFinite(progress) && progress >= 0 ? Math.min(1, progress) : null,
  };
  const toNextPoint = () => {
    if (next.point) next.point = Math.min(3, next.point + 1);
    next.pictures = 0;
    next.turned = null;
  };

  if (RETRIES.includes(step)) {
    next.retrying = true;
  } else if (step === 'capturing') {
    if (!run.retrying) next.pictures += 1;
    next.retrying = false;
    // The picture after the one that showed the axis far enough belongs to the next point
    if (blind && run.point !== 3 && run.turned !== null && next.pictures === 2) {
      toNextPoint();
      next.pictures = 1;
      next.turned = 0;
    }
  } else if (MOVES.includes(step)) {
    const [, turned, target] = String(status).match(TURN) ?? [];
    // Between two pieces of the same way there is a picture only without a mount
    if (run.pictures > 0 && (!blind || run.turned === null)) toNextPoint();
    next.pictures = 0;
    if (turned) {
      next.turned = number(turned);
      next.turnTarget = number(target);
      next.progress = next.turnTarget ? Math.min(1, next.turned / next.turnTarget) : null;
    }
  } else if (step === 'turnedEnough') {
    next.turned = run.turnTarget;
  } else if (step === 'settling') {
    next.turned = null;
  }
  return next;
}

/** How far from the center of the target, 0 to 1. Logarithmic: the last arc minutes matter most. */
export function targetRadius(arcmin) {
  return Math.min(1, Math.log1p(Math.abs(arcmin)) / Math.log1p(RIM));
}

/** Where the mount's axis sits on the target, each -1 to 1, y downwards. The arrows of correction() lead to the center. */
export function targetPosition({ azimuthDeg, altitudeDeg }, southern = false) {
  const x = azimuthDeg;
  const y = southern ? altitudeDeg : -altitudeDeg;
  const length = Math.hypot(x, y);
  if (!length) return { x: 0, y: 0 };
  const radius = targetRadius(length * ARCMIN);
  return { x: (x / length) * radius, y: (y / length) * radius };
}

const TRAIL_LENGTH = 40;
const TRAIL_STEP = 0.04;

/** The way so far, without the points nobody could tell apart. The first one always stays. */
export function extendTrail(trail, measurement) {
  const last = trail[trail.length - 1];
  if (last) {
    const from = targetPosition(last);
    const to = targetPosition(measurement);
    if (Math.hypot(from.x - to.x, from.y - to.y) < TRAIL_STEP) return trail;
  }
  const longer = [...trail, measurement];
  return longer.length > TRAIL_LENGTH ? [longer[0], ...longer.slice(2)] : longer;
}
