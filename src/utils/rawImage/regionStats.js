/**
 * Region statistics for the loupe: the plugin's
 * GET /api/raw-image/{prepared|history|livestack}/region-stats?x=&y=&w=&h= routes measure a
 * rectangle of the full-resolution raw data. The loupe works in the displayed image's natural
 * pixels, which are the JPEG's or the stretched preview's and smaller than the sensor frame.
 */

// Edge length of the loupe window in CSS pixels (ImageLoupePreview.vue). At zoom factor z the
// window shows SIZE / z natural pixels of the displayed image.
export const LOUPE_SIZE = 160;

// Wait this long after the last loupe move before asking the plugin.
export const REGION_STATS_DEBOUNCE_MS = 150;

/**
 * Maps the square under the loupe to full-resolution pixels.
 *
 * Image rotation in the view does not matter: it turns in steps of 90°, so the loupe still
 * covers an axis-aligned square of the unrotated image around its center.
 *
 * @param {{ naturalX: number, naturalY: number, naturalWidth: number, naturalHeight: number,
 *           zoomFactor?: number }} loupe  center and size in the displayed image's pixels
 * @param {number} sourceWidth   full-resolution width from the raw-image header
 * @param {number} sourceHeight  full-resolution height from the raw-image header
 * @returns {{ x: number, y: number, w: number, h: number } | null}  clamped to the frame;
 *          null when nothing of it lies inside
 */
export function loupeSourceRegion(loupe, sourceWidth, sourceHeight) {
  if (!loupe || !(sourceWidth > 0) || !(sourceHeight > 0)) return null;
  const { naturalX, naturalY, naturalWidth, naturalHeight } = loupe;
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) return null;
  if (!Number.isFinite(naturalX) || !Number.isFinite(naturalY)) return null;

  const zoom = loupe.zoomFactor > 0 ? loupe.zoomFactor : 1;
  const half = LOUPE_SIZE / zoom / 2;
  const scaleX = sourceWidth / naturalWidth;
  const scaleY = sourceHeight / naturalHeight;

  // Size first, then position, so the loupe's square stays a square of the same size
  // wherever it sits (rounding both edges separately makes it jitter by a pixel).
  const span = (scale) => Math.max(1, Math.round(2 * half * scale));
  const start = (center, scale, size) => Math.round(center * scale - size / 2);
  const w = span(scaleX);
  const h = span(scaleY);
  const x0 = start(naturalX, scaleX, w);
  const y0 = start(naturalY, scaleY, h);
  const x = Math.max(0, x0);
  const y = Math.max(0, y0);
  const x1 = Math.min(sourceWidth, x0 + w);
  const y1 = Math.min(sourceHeight, y0 + h);
  if (x1 <= x || y1 <= y) return null;
  return { x, y, w: x1 - x, h: y1 - y };
}

/**
 * What a failed region-stats request means for the panel. The plugin's own errors carry a
 * `code` in their JSON body; a 404/405 without one means the plugin predates the route.
 */
export function regionStatsErrorCode(error) {
  if (error?.regionStatsCode) return error.regionStatsCode;
  const data = error?.response?.data;
  let code = null;
  if (data && typeof data === 'object' && !(data instanceof ArrayBuffer)) {
    code = typeof data.code === 'string' ? data.code : null;
  } else if (typeof data === 'string' && data.trim().startsWith('{')) {
    try {
      code = JSON.parse(data)?.code ?? null;
    } catch {
      code = null;
    }
  }
  if (code) return code;
  const status = error?.response?.status;
  if (status === 404 || status === 405) return 'unsupported';
  return 'error';
}

/** Channel labels of the rows: R, G, B for color data, L for a mono frame. */
export function regionChannelLabels(count) {
  return count === 3 ? ['R', 'G', 'B'] : Array.from({ length: count }, () => 'L');
}

/** Compact pixel count for the tables; the exact number goes into the cell's tooltip. */
export function formatCount(count) {
  if (count >= 1e6) return `${(count / 1e6).toFixed(1)}M`;
  if (count >= 1e4) return `${Math.round(count / 1e3)}k`;
  return String(count);
}

/** A fraction as a percentage, with more digits for tiny non-zero values. */
export function formatPercent(fraction) {
  return `${(fraction * 100).toFixed(fraction > 0 && fraction < 0.001 ? 3 : 2)}%`;
}

/**
 * Display rows for the region table, one per channel of the reply. `minCount`/`maxCount` are
 * the exact pixel counts at min and max ("max 65535 ×17" = 17 saturated pixels).
 */
export function regionStatsRows(stats) {
  if (!Array.isArray(stats)) return [];
  const labels = regionChannelLabels(stats.length);
  return stats.map((s, i) => ({
    label: labels[i],
    count: s.count,
    mean: Number(s.mean).toFixed(1),
    median: s.median,
    mad: s.mad,
    min: s.min,
    max: s.max,
    minCount: s.countAtMin,
    maxCount: s.countAtMax,
    minCountText: `×${formatCount(s.countAtMin)}`,
    maxCountText: `×${formatCount(s.countAtMax)}`,
    clipped: `${formatPercent(s.clipLow)} / ${formatPercent(s.clipHigh)}`,
  }));
}

/**
 * Where the loupe region's per-channel range sits on the whole-image histogram: a line from
 * min to max with a tick at the median, in the chart's pixel columns. The chart stays the
 * whole image (its levels stretch the whole image); the marks only place the region in it.
 *
 * @param {Array<{min:number, median:number, max:number}>} stats  region stats, one per channel
 * @param {{ lo: number, hi: number }} view  ADU range the chart shows (hi exclusive)
 * @param {number} width   chart width in pixels
 * @param {number[]} [offsets]  per-channel background shift the chart applies (linked color)
 * @returns {Array<{ x0:number, x1:number, xMedian:number|null, beyondLow:boolean,
 *           beyondHigh:boolean }|null>}  null for a channel entirely outside the view
 */
export function regionMarks(stats, view, width, offsets = []) {
  if (!Array.isArray(stats) || !(width > 0) || !(view?.hi > view?.lo)) return [];
  const scale = width / (view.hi - view.lo);
  // Center of the value's bin: column i covers [lo + i/scale, lo + (i+1)/scale).
  const toX = (value, shift) => (value + 0.5 - shift - view.lo) * scale;
  return stats.map((s, c) => {
    const shift = offsets[c] ?? 0;
    const rawX0 = toX(s.min, shift);
    const rawX1 = toX(s.max, shift);
    if (rawX1 < 0 || rawX0 > width) return null;
    const xMedian = toX(s.median, shift);
    return {
      x0: Math.max(0, rawX0),
      x1: Math.min(width, rawX1),
      xMedian: xMedian >= 0 && xMedian <= width ? xMedian : null,
      beyondLow: rawX0 < 0,
      beyondHigh: rawX1 > width,
    };
  });
}
