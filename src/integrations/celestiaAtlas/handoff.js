// What other pages hand to the sky atlas (store.skyAtlasPlan). Pure helpers; opening the atlas is
// the job of src/composables/useSkyAtlas.js.
//
// {
//   name, coordinates: { raDeg, decDeg, frame: 'J2000' },
//   positionAngle: degrees or null (nothing handed over),
//   mosaic: { columns, rows, overlapPercent, preserveAlignment } or null,
//   edit: { id, fingerprint, scrollY } only while a sequence target is being edited
// }
// Telescopius mosaics carry `panels` with their own coordinates instead of one position.
import { degreesToDMS, degreesToHMS } from '../../utils/utils.js';
import { normalizeRaDeg } from './contracts.js';
import { normalizePositionAngleDegrees } from './positionAngle.js';

const DEG = Math.PI / 180;
const MAX_MOSAIC_SIDE = 20;
const MAX_MOSAIC_OVERLAP = 50;
const FRAME_MARGIN = 8;
// Fits the 75 px that a phone 320 px high leaves between the bars of the editor under a guide graph
const MIN_FRAME_RADIUS = 28;

function mosaicSide(value) {
  const side = Number(value);
  return Number.isInteger(side) && side >= 1 && side <= MAX_MOSAIC_SIDE ? side : null;
}

function normalizeMosaic(mosaic) {
  const columns = mosaicSide(mosaic?.columns);
  const rows = mosaicSide(mosaic?.rows);
  if (columns === null || rows === null) return null;
  const overlap = Number(mosaic.overlapPercent);
  return {
    columns,
    rows,
    overlapPercent: Number.isFinite(overlap)
      ? Math.max(0, Math.min(MAX_MOSAIC_OVERLAP, overlap))
      : 0,
    preserveAlignment: mosaic.preserveAlignment !== false,
  };
}

/**
 * A target for the atlas from J2000 coordinates in degrees (not hours), or null when they are
 * missing or out of range. Rotation and mosaic are explicit: what is not given is reset in the
 * atlas instead of being left over from the target before.
 */
export function createAtlasTarget({ name, raDeg, decDeg, positionAngle = null, mosaic = null }) {
  if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg) || Math.abs(decDeg) > 90) return null;
  const ra = normalizeRaDeg(raDeg);
  return {
    name: String(name ?? '').trim() || `RA ${degreesToHMS(ra)} Dec ${degreesToDMS(decDeg)}`,
    coordinates: { raDeg: ra, decDeg, frame: 'J2000' },
    positionAngle: normalizePositionAngleDegrees(positionAngle),
    mosaic: normalizeMosaic(mosaic),
  };
}

// The controls take up to this much at the top and at the bottom of the sky. A phone held upright
// has the high ones, however small it is. They may cover a corner of the frame rather than leave it
// too small to work with.
function availableRadius(width, height) {
  const controls = width > height && height <= 480 ? 80 : 280;
  return Math.max(
    0.32 * Math.min(width, height),
    Math.min(width / 2 - 2 * FRAME_MARGIN, height / 2 - controls)
  );
}

/**
 * Field of view (degrees across the canvas width) that shows the whole camera frame or mosaic,
 * at any rotation, between the controls. `free` is the distance in pixels from the centre of the sky
 * to the nearest control; without it the usual size of the controls is assumed. Undefined without a
 * camera field: the atlas then keeps its own zoom.
 */
export function framingFovDeg({ cameraFov, mosaic = null, width, height, free = null }) {
  if (!(cameraFov?.widthDeg > 0) || !(cameraFov?.heightDeg > 0) || !(width > 0) || !(height > 0)) {
    return undefined;
  }
  const step = 1 - (mosaic?.overlapPercent ?? 0) / 100;
  const fieldWidth = cameraFov.widthDeg * (1 + ((mosaic?.columns ?? 1) - 1) * step);
  const fieldHeight = cameraFov.heightDeg * (1 + ((mosaic?.rows ?? 1) - 1) * step);
  const radius = Math.min(60, Math.hypot(fieldWidth, fieldHeight) / 2);
  const available =
    free === null
      ? availableRadius(width, height)
      : Math.max(MIN_FRAME_RADIUS, Math.min(width / 2, free) - FRAME_MARGIN);
  const fov = (2 * Math.atan((width / (2 * available)) * Math.tan(radius * DEG))) / DEG;
  return Math.min(120, fov);
}
