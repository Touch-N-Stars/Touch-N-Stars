import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOUPE_SIZE,
  formatCount,
  formatPercent,
  loupeSourceRegion,
  regionChannelLabels,
  regionStatsErrorCode,
  regionMarks,
  regionStatsRows,
} from '../rawImage/regionStats.js';

// ----------------------------------------------------------------- coordinate mapping

test('the loupe square on a downscaled JPEG maps to full-resolution pixels', () => {
  // 4000 × 3000 sensor frame shown as a 1000 × 750 JPEG: one natural pixel = 4 source pixels.
  const loupe = { naturalX: 500, naturalY: 375, naturalWidth: 1000, naturalHeight: 750 };
  const half = LOUPE_SIZE / 2;
  assert.deepEqual(loupeSourceRegion(loupe, 4000, 3000), {
    x: (500 - half) * 4,
    y: (375 - half) * 4,
    w: LOUPE_SIZE * 4,
    h: LOUPE_SIZE * 4,
  });
});

test('higher loupe zoom covers a proportionally smaller region', () => {
  const loupe = { naturalX: 500, naturalY: 375, naturalWidth: 1000, naturalHeight: 750 };
  const at1 = loupeSourceRegion({ ...loupe, zoomFactor: 1 }, 4000, 3000);
  const at2 = loupeSourceRegion({ ...loupe, zoomFactor: 2 }, 4000, 3000);
  const at4 = loupeSourceRegion({ ...loupe, zoomFactor: 4 }, 4000, 3000);
  assert.equal(at2.w, at1.w / 2);
  assert.equal(at4.w, at1.w / 4);
  assert.equal(at4.w, 160);
  // Still centerd on the same point.
  assert.equal(at4.x + at4.w / 2, 2000);
  assert.equal(at4.y + at4.h / 2, 1500);
});

test('x and y scale independently (sourceWidth/naturalWidth, sourceHeight/naturalHeight)', () => {
  const loupe = { naturalX: 100, naturalY: 100, naturalWidth: 200, naturalHeight: 200 };
  const region = loupeSourceRegion({ ...loupe, zoomFactor: 4 }, 400, 800);
  assert.deepEqual(region, { x: 160, y: 320, w: 80, h: 160 });
});

test('a fractional center at 1:1 keeps the square size and rounds its position', () => {
  const loupe = {
    naturalX: 100.5,
    naturalY: 50.25,
    naturalWidth: 2000,
    naturalHeight: 1000,
    zoomFactor: 4,
  };
  // 40 × 40 around (100.5, 50.25): x from 80.5 (→ 81), y from 30.25 (→ 30).
  assert.deepEqual(loupeSourceRegion(loupe, 2000, 1000), { x: 81, y: 30, w: 40, h: 40 });
});

test('the square stays square and the same size wherever the loupe sits', () => {
  // 4000 × 3000 frame behind a 2048 × 1536 preview (scale 1.953125), as seen on the PINS VM.
  const sizes = new Set();
  for (const [naturalX, naturalY] of [
    [527.3, 330.8],
    [600.1, 700.6],
    [1024, 768],
    [333.33, 999.99],
  ]) {
    const r = loupeSourceRegion(
      { naturalX, naturalY, naturalWidth: 2048, naturalHeight: 1536 },
      4000,
      3000
    );
    assert.equal(r.w, r.h);
    sizes.add(r.w);
  }
  assert.deepEqual([...sizes], [Math.round(LOUPE_SIZE * 1.953125)]);
});

test('a square over the frame edge is clamped to the frame', () => {
  const loupe = { naturalX: 2, naturalY: 748, naturalWidth: 1000, naturalHeight: 750 };
  const region = loupeSourceRegion(loupe, 4000, 3000);
  assert.equal(region.x, 0);
  assert.equal(region.y + region.h, 3000);
  assert.equal(region.w, (2 + LOUPE_SIZE / 2) * 4);
  assert.equal(region.h, 3000 - (748 - LOUPE_SIZE / 2) * 4);
});

test('nothing to measure without a loupe position or frame size', () => {
  const loupe = { naturalX: 10, naturalY: 10, naturalWidth: 100, naturalHeight: 100 };
  assert.equal(loupeSourceRegion(null, 100, 100), null);
  assert.equal(loupeSourceRegion(loupe, 0, 100), null);
  assert.equal(loupeSourceRegion({ ...loupe, naturalWidth: 0 }, 100, 100), null);
  assert.equal(loupeSourceRegion({ ...loupe, naturalX: NaN }, 100, 100), null);
  // Entirely outside (cannot happen from a touch, but must not produce an empty request).
  assert.equal(loupeSourceRegion({ ...loupe, naturalX: 500, zoomFactor: 4 }, 100, 100), null);
});

// ----------------------------------------------------------------- errors

const httpError = (status, data) => ({ response: { status, data } });

test('a 404 or 405 without a plugin code means the plugin predates the route', () => {
  assert.equal(regionStatsErrorCode(httpError(404, '<html>Not Found</html>')), 'unsupported');
  assert.equal(regionStatsErrorCode(httpError(405, '')), 'unsupported');
  assert.equal(regionStatsErrorCode({ regionStatsCode: 'unsupported' }), 'unsupported');
});

test("the plugin's own error codes are kept, also on a 404", () => {
  const body = (code) => ({ success: false, code, error: 'x' });
  assert.equal(regionStatsErrorCode(httpError(404, body('no-image'))), 'no-image');
  assert.equal(regionStatsErrorCode(httpError(404, body('file-not-found'))), 'file-not-found');
  assert.equal(
    regionStatsErrorCode(httpError(409, body('livestack-save-disabled'))),
    'livestack-save-disabled'
  );
  assert.equal(regionStatsErrorCode(httpError(400, body('invalid-region'))), 'invalid-region');
  // A body that arrived as text (no JSON content type) still carries the code.
  assert.equal(regionStatsErrorCode(httpError(404, JSON.stringify(body('no-image')))), 'no-image');
});

test('anything else is a generic error', () => {
  assert.equal(regionStatsErrorCode(httpError(500, 'boom')), 'error');
  assert.equal(regionStatsErrorCode(new Error('Network Error')), 'error');
});

// ----------------------------------------------------------------- rows for the table

const stat = (over) => ({
  count: 1600,
  min: 100,
  max: 4000,
  mean: 512.345,
  median: 500,
  mad: 12,
  clipLow: 0,
  clipHigh: 0,
  countAtMin: 3,
  countAtMax: 1,
  ...over,
});

test('color replies get R, G, B rows; mono replies one L row', () => {
  assert.deepEqual(regionChannelLabels(3), ['R', 'G', 'B']);
  assert.deepEqual(regionChannelLabels(1), ['L']);
  const color = regionStatsRows([stat({ count: 400 }), stat({ count: 800 }), stat()]);
  assert.deepEqual(
    color.map((r) => r.label),
    ['R', 'G', 'B']
  );
  assert.equal(color[1].count, 800);
  assert.deepEqual(
    regionStatsRows([stat()]).map((r) => r.label),
    ['L']
  );
  assert.deepEqual(regionStatsRows(null), []);
});

test('min and max carry their pixel counts like the whole-image table ("65535 ×17")', () => {
  const [row] = regionStatsRows([
    stat({ max: 65535, countAtMax: 17, min: 0, countAtMin: 25000, clipHigh: 17 / 1600 }),
  ]);
  assert.equal(row.max, 65535);
  assert.equal(row.maxCountText, '×17');
  assert.equal(row.maxCount, 17);
  assert.equal(row.minCountText, '×25k');
  assert.equal(row.mean, '512.3');
  assert.equal(row.clipped, '0.00% / 1.06%');
});

test('count and percentage formatting', () => {
  assert.equal(formatCount(9999), '9999');
  assert.equal(formatCount(12345), '12k');
  assert.equal(formatCount(2_500_000), '2.5M');
  assert.equal(formatPercent(0), '0.00%');
  assert.equal(formatPercent(0.0005), '0.050%');
  assert.equal(formatPercent(0.25), '25.00%');
});

// ----------------------------------------------------------------- marks on the chart

test('region marks sit on the chart axis: min to max with the median between', () => {
  // View 1000..2000 over 1000 px: one ADU per pixel, bin centers at +0.5.
  const [mark] = regionMarks(
    [{ min: 1100, median: 1250, max: 1400 }],
    { lo: 1000, hi: 2000 },
    1000
  );
  assert.deepEqual(mark, {
    x0: 100.5,
    x1: 400.5,
    xMedian: 250.5,
    beyondLow: false,
    beyondHigh: false,
  });
});

test('a saturated region max beyond the zoomed view is pinned to the edge and flagged', () => {
  const [mark] = regionMarks(
    [{ min: 1500, median: 1600, max: 65535 }],
    { lo: 1000, hi: 2000 },
    500
  );
  assert.equal(mark.x1, 500);
  assert.equal(mark.beyondHigh, true);
  assert.equal(mark.beyondLow, false);
  assert.equal(mark.xMedian, 300.25);
});

test('a channel entirely outside the view has no mark; a median outside has no tick', () => {
  const marks = regionMarks(
    [
      { min: 10, median: 20, max: 30 },
      { min: 500, median: 2500, max: 3000 },
    ],
    { lo: 1000, hi: 2000 },
    1000
  );
  assert.equal(marks[0], null);
  assert.equal(marks[1].xMedian, null);
  assert.equal(marks[1].beyondLow, true);
  assert.equal(marks[1].beyondHigh, true);
});

test('linked color marks move with the background shift the chart applies', () => {
  // The chart draws channel c over values lo + offset .. hi + offset.
  const stats = [
    { min: 1100, median: 1200, max: 1300 },
    { min: 4100, median: 4200, max: 4300 },
  ];
  const [r, g] = regionMarks(stats, { lo: 1000, hi: 2000 }, 1000, [0, 3000]);
  assert.equal(r.xMedian, 200.5);
  assert.equal(g.xMedian, 200.5);
});

test('no marks without stats or a usable view', () => {
  assert.deepEqual(regionMarks(null, { lo: 0, hi: 10 }, 100), []);
  assert.deepEqual(regionMarks([{ min: 1, median: 2, max: 3 }], { lo: 5, hi: 5 }, 100), []);
  assert.deepEqual(regionMarks([{ min: 1, median: 2, max: 3 }], { lo: 0, hi: 10 }, 0), []);
});
