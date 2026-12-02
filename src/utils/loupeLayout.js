import { LOUPE_SIZE } from '@/utils/rawImage/regionStats';

// The preview window sits this far above the finger (CSS pixels), and keeps this distance to
// the viewport edges.
export const LOUPE_FINGER_OFFSET = 56;
export const LOUPE_EDGE_PADDING = 8;
// Distance between the preview window (or the region outline) and the statistics overlay.
export const LOUPE_STATS_GAP = 8;

/**
 * Where the magnified preview window sits for a finger at (clientX, clientY): centered above
 * the finger, below it near the top of the screen, and kept inside the viewport.
 *
 * @returns {{ left: number, top: number, width: number, height: number }} viewport pixels
 */
export function loupePreviewRect({ clientX, clientY }, viewport) {
  const half = LOUPE_SIZE / 2;
  let left = clientX - half;
  let top = clientY - LOUPE_FINGER_OFFSET - LOUPE_SIZE;
  if (top < LOUPE_EDGE_PADDING) top = clientY + LOUPE_FINGER_OFFSET;

  const maxLeft = Math.max(LOUPE_EDGE_PADDING, viewport.width - LOUPE_SIZE - LOUPE_EDGE_PADDING);
  const maxTop = Math.max(LOUPE_EDGE_PADDING, viewport.height - LOUPE_SIZE - LOUPE_EDGE_PADDING);
  left = Math.min(Math.max(left, LOUPE_EDGE_PADDING), maxLeft);
  top = Math.min(Math.max(top, LOUPE_EDGE_PADDING), maxTop);
  return { left, top, width: LOUPE_SIZE, height: LOUPE_SIZE };
}

/**
 * The square the loupe measured, drawn on the image once the preview is gone. Same square as
 * the region statistics (LOUPE_SIZE / zoom natural pixels around the loupe's center), clipped
 * to the image like the plugin clamps the region.
 *
 * @param {{ naturalX: number, naturalY: number, naturalWidth: number, naturalHeight: number,
 *           zoomFactor?: number }} region  loupe position in the displayed image's pixels
 * @param {{ left: number, top: number, width: number, height: number }} bounds  the image's
 *        on-screen box in container pixels (calculateContainedImageBounds)
 * @param {number} rotation  view rotation in degrees, a multiple of 90
 * @returns {{ left: number, top: number, width: number, height: number } | null}  container
 *          pixels; null when nothing of it is on the image
 */
export function loupeRegionOutline(region, bounds, rotation = 0) {
  if (!region || !bounds || !(bounds.width > 0) || !(bounds.height > 0)) return null;
  const { naturalX, naturalY, naturalWidth, naturalHeight } = region;
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) return null;
  if (!Number.isFinite(naturalX) || !Number.isFinite(naturalY)) return null;

  const turn = ((rotation % 360) + 360) % 360;
  const sideways = turn === 90 || turn === 270;
  // Fractions of the unrotated image, turned into fractions (u, v) of the on-screen box: the
  // inverse of clientPointToNaturalPoint.
  const nx = naturalX / naturalWidth;
  const ny = naturalY / naturalHeight;
  let u;
  let v;
  switch (turn) {
    case 90:
      u = 1 - ny;
      v = nx;
      break;
    case 180:
      u = 1 - nx;
      v = 1 - ny;
      break;
    case 270:
      u = ny;
      v = 1 - nx;
      break;
    default:
      u = nx;
      v = ny;
  }
  const zoom = region.zoomFactor > 0 ? region.zoomFactor : 1;
  const side = ((LOUPE_SIZE / zoom) * bounds.width) / (sideways ? naturalHeight : naturalWidth);
  const cx = bounds.left + u * bounds.width;
  const cy = bounds.top + v * bounds.height;
  const left = Math.max(bounds.left, cx - side / 2);
  const top = Math.max(bounds.top, cy - side / 2);
  const right = Math.min(bounds.left + bounds.width, cx + side / 2);
  const bottom = Math.min(bounds.top + bounds.height, cy + side / 2);
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}

const overlaps = (a, b) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

/**
 * Where the statistics overlay goes next to the loupe: beside the anchor (the preview window,
 * or the region outline after a resize) on the side with more room, wide if it fits and
 * compact otherwise; above or below when neither side has room (a phone in portrait), again
 * wide before compact. It never covers the finger, which sits under the preview.
 *
 * @param {{ left: number, top: number, width: number, height: number }} anchor  viewport pixels
 * @param {{ wide: {width:number,height:number}, compact: {width:number,height:number} }} sizes
 * @param {{ width: number, height: number }} viewport
 * @param {{ x: number, y: number } | null} [finger]  touch point while dragging
 * @returns {{ left: number, top: number, variant: 'wide'|'compact' }}
 */
export function loupeStatsPlacement(anchor, sizes, viewport, finger = null) {
  const pad = LOUPE_EDGE_PADDING;
  const gap = LOUPE_STATS_GAP;
  const clampLeft = (left, width) =>
    Math.min(Math.max(left, pad), Math.max(pad, viewport.width - width - pad));
  const clampTop = (top, height) =>
    Math.min(Math.max(top, pad), Math.max(pad, viewport.height - height - pad));
  const fits = (box) =>
    box.left >= pad &&
    box.top >= pad &&
    box.left + box.width <= viewport.width - pad &&
    box.top + box.height <= viewport.height - pad;
  // The finger with a margin, so the box does not sit right against the fingertip either.
  const fingerBox = finger
    ? { left: finger.x - 24, top: finger.y - 24, width: 48, height: 48 }
    : null;

  // Left or right, whichever has more room, before the other.
  const roomRight = viewport.width - (anchor.left + anchor.width);
  const beside = (variant) => {
    const { width, height } = sizes[variant];
    const top = clampTop(anchor.top, height);
    const sides = [
      { left: anchor.left + anchor.width + gap, top },
      { left: anchor.left - gap - width, top },
    ];
    if (anchor.left > roomRight) sides.reverse();
    return sides.map((pos) => ({ ...pos, width, height, variant }));
  };
  const aboveOrBelow = (variant) => {
    const { width, height } = sizes[variant];
    const left = clampLeft(anchor.left + (anchor.width - width) / 2, width);
    return [
      { left, top: anchor.top - gap - height, width, height, variant },
      { left, top: anchor.top + anchor.height + gap, width, height, variant },
    ];
  };

  const order = [
    ...beside('wide'),
    ...beside('compact'),
    ...aboveOrBelow('wide'),
    ...aboveOrBelow('compact'),
  ];
  for (const box of order) {
    if (fits(box) && !(fingerBox && overlaps(box, fingerBox))) {
      return { left: box.left, top: box.top, variant: box.variant };
    }
  }
  // Nothing fits cleanly (a very small screen): compact, inside the viewport, under the anchor.
  const { width, height } = sizes.compact;
  return {
    left: clampLeft(anchor.left, width),
    top: clampTop(anchor.top + anchor.height + gap, height),
    variant: 'compact',
  };
}

// Columns of the statistics overlay (ImageLoupeStats.vue), widths in CSS pixels at 11px
// monospace, enough for the numbers and the English column headers. The compact box fits above
// or below the preview on a phone in portrait; the wide one adds mean and MAD where a side of
// the preview has room.
export const LOUPE_STATS_LABEL_WIDTH = 12;
const MEDIAN = { key: 'median', label: 'components.helpers.histogram.median', width: 44 };
const MEAN = { key: 'mean', label: 'components.helpers.histogram.mean', width: 52 };
const MAD = { key: 'mad', label: 'components.helpers.histogram.mad', width: 36 };
const MAX = { key: 'max', label: 'components.helpers.histogram.max', width: 72 };
const CLIP = { key: 'clipHigh', label: 'components.helpers.histogram.clipped', width: 50 };
export const LOUPE_STATS_COLUMNS = {
  compact: [MEDIAN, MAX, CLIP],
  wide: [MEDIAN, MEAN, MAD, MAX, CLIP],
};
// Space kept between a column header that fills its column and the header before it.
export const LOUPE_STATS_HEADER_GAP = 6;
const STATS_PADDING_X = 6;
const STATS_PADDING_Y = 4;
const STATS_LINE = 14;

/**
 * The overlay's columns with their widths for the current language: a column grows where its
 * translated header is wider than the numbers need (German "Abgeschnitten"), so no header is
 * cut off.
 *
 * @param {'wide'|'compact'} variant
 * @param {Record<string, number>} [headerWidths]  rendered header width per column key, px
 */
export function loupeStatsColumns(variant, headerWidths = {}) {
  return LOUPE_STATS_COLUMNS[variant].map((column) => {
    const header = headerWidths[column.key];
    const needed = header > 0 ? Math.ceil(header) + LOUPE_STATS_HEADER_GAP : 0;
    return { ...column, width: Math.max(column.width, needed) };
  });
}

/**
 * Fixed size of the statistics overlay: a header line, then a column header and one line per
 * channel (none while there are no numbers yet or on an error).
 */
export function loupeStatsSize(variant, rows, headerWidths = {}) {
  const columns = loupeStatsColumns(variant, headerWidths);
  const width =
    LOUPE_STATS_LABEL_WIDTH + columns.reduce((sum, c) => sum + c.width, 0) + 2 * STATS_PADDING_X;
  const lines = 1 + (rows > 0 ? 1 + rows : 0);
  return { width, height: lines * STATS_LINE + 2 * STATS_PADDING_Y };
}
