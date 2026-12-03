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

const overlapArea = (a, b) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

// What a touching finger covers: a band around the touch point that runs from just above it to
// the bottom of the screen, since the finger and the hand come from below.
export const LOUPE_FINGER_HALF_WIDTH = 40;
export const LOUPE_FINGER_REACH = 28;

/**
 * Whether the screen is wide enough for the wide overlay beside the preview wherever the finger
 * is: true when it fits beside a preview in the middle of the screen, since one side of the
 * preview always has at least that much room. The box keeps one set of columns per screen size,
 * so they do not change while the finger moves.
 */
export function loupeStatsVariant(sizes, viewport) {
  const insets = viewport.insets ?? {};
  const usable = viewport.width - (insets.left ?? 0) - (insets.right ?? 0);
  const side = (usable - LOUPE_SIZE) / 2;
  return side >= LOUPE_STATS_GAP + sizes.wide.width + LOUPE_EDGE_PADDING ? 'wide' : 'compact';
}

/**
 * Where the statistics overlay goes next to the loupe: beside the anchor (the preview window,
 * or the region outline after a resize) on the side with more room; above or below the anchor
 * when neither side has room (a phone in portrait); above the finger when the preview sits
 * below it (near the top of the screen). It never covers the anchor, and covers the finger or
 * the hand below it only where no place is free: then it sits right under the preview. It stays
 * clear of the safe-area insets (notch, rounded corners, home indicator). The variant comes from
 * loupeStatsVariant.
 *
 * @param {{ left: number, top: number, width: number, height: number }} anchor  viewport pixels
 * @param {{ wide: {width:number,height:number}, compact: {width:number,height:number} }} sizes
 * @param {{ width: number, height: number,
 *           insets?: { top?: number, right?: number, bottom?: number, left?: number } }} viewport
 * @param {{ x: number, y: number } | null} [finger]  last touch point, null after a resize
 * @returns {{ left: number, top: number, variant: 'wide'|'compact' }}
 */
export function loupeStatsPlacement(anchor, sizes, viewport, finger = null) {
  const pad = LOUPE_EDGE_PADDING;
  const gap = LOUPE_STATS_GAP;
  const insets = viewport.insets ?? {};
  const minX = (insets.left ?? 0) + pad;
  const minY = (insets.top ?? 0) + pad;
  const maxX = viewport.width - (insets.right ?? 0) - pad;
  const maxY = viewport.height - (insets.bottom ?? 0) - pad;
  const clampLeft = (left, width) => Math.min(Math.max(left, minX), Math.max(minX, maxX - width));
  const clampTop = (top, height) => Math.min(Math.max(top, minY), Math.max(minY, maxY - height));
  const fits = (box) =>
    box.left >= minX &&
    box.top >= minY &&
    box.left + box.width <= maxX &&
    box.top + box.height <= maxY;
  const fingerZone = finger
    ? {
        left: finger.x - LOUPE_FINGER_HALF_WIDTH,
        top: finger.y - LOUPE_FINGER_REACH,
        width: 2 * LOUPE_FINGER_HALF_WIDTH,
        height: Math.max(0, viewport.height - (finger.y - LOUPE_FINGER_REACH)),
      }
    : null;

  // Left or right, whichever has more room, before the other.
  const roomRight = viewport.width - (anchor.left + anchor.width);
  const beside = (variant) => {
    const { width, height } = sizes[variant];
    const top = clampTop(anchor.top, height);
    const sides = [
      { left: clampLeft(anchor.left + anchor.width + gap, width), top },
      { left: clampLeft(anchor.left - gap - width, width), top },
    ];
    if (anchor.left > roomRight) sides.reverse();
    return sides.map((pos) => ({ ...pos, width, height, variant }));
  };
  const aboveOrBelow = (variant) => {
    const { width, height } = sizes[variant];
    const left = clampLeft(anchor.left + (anchor.width - width) / 2, width);
    return [
      { left, top: clampTop(anchor.top - gap - height, height), width, height, variant },
      { left, top: clampTop(anchor.top + anchor.height + gap, height), width, height, variant },
    ];
  };
  const aboveFinger = (variant) => {
    if (!finger) return [];
    const { width, height } = sizes[variant];
    return [
      {
        left: clampLeft(finger.x - width / 2, width),
        top: clampTop(finger.y - LOUPE_FINGER_REACH - gap - height, height),
        width,
        height,
        variant,
      },
    ];
  };

  const variant = loupeStatsVariant(sizes, viewport);
  const order = [...beside(variant), ...aboveOrBelow(variant), ...aboveFinger(variant)];
  const inside = order.filter(fits);
  const covers = (box) =>
    overlapArea(box, anchor) > 0 || (fingerZone && overlapArea(box, fingerZone) > 0);
  const clear = inside.find((box) => !covers(box));
  if (clear) return { left: clear.left, top: clear.top, variant };

  // No free place (a phone in portrait with the finger high on the image): right under the
  // preview, which keeps the preview whole; the finger may cover it until it lifts.
  const { width, height } = sizes[variant];
  return {
    left: clampLeft(anchor.left + (anchor.width - width) / 2, width),
    top: clampTop(anchor.top + anchor.height + gap, height),
    variant,
  };
}

// Columns of the statistics overlay (ImageLoupeStats.vue), widths in CSS pixels at 11px
// monospace, enough for the numbers and the English column headers. The compact box is for
// phones; the wide one adds mean and MAD where the screen has room for it beside the preview
// (loupeStatsVariant).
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
