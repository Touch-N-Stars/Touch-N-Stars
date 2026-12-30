import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOUPE_SIZE,
  formatCount,
  formatPercent,
  loupeFractionRegion,
  regionChannelLabels,
  regionStatsErrorCode,
  regionMarks,
  regionStatsRows,
} from '../rawImage/regionStats.js';

// ----------------------------------------------------------------- coordinate mapping

const close = (actual, expected) => {
  for (const key of Object.keys(expected)) {
    assert.ok(Math.abs(actual[key] - expected[key]) < 1e-12, `${key}: ${actual[key]}`);
  }
};

test('the loupe square goes out as fractions of the displayed image', () => {
  // 1000 × 750 JPEG of any frame: the 160 px square around (500, 375).
  const loupe = { naturalX: 500, naturalY: 375, naturalWidth: 1000, naturalHeight: 750 };
  close(loupeFractionRegion(loupe), {
    fx: (500 - LOUPE_SIZE / 2) / 1000,
    fy: (375 - LOUPE_SIZE / 2) / 750,
    fw: LOUPE_SIZE / 1000,
    fh: LOUPE_SIZE / 750,
  });
});

// The plugin's MapFractionalRegion tests use exactly these fractions and expect the pixel
// regions noted here (computed with the earlier pixel mapping of this file), so app and plugin
// agree on which pixels a loupe position measures.
test('fractions match the cases the plugin maps to pixels', () => {
  const cases = [
    // loupe, fractions; plugin result for the frame in the comment
    [
      { naturalX: 800.3, naturalY: 535.7, naturalWidth: 1600, naturalHeight: 1071, zoomFactor: 4 },
      { fx: 0.4876875, fy: 0.4815126050420169, fw: 0.025, fh: 0.03734827264239029 },
    ], // 6224 × 4168 → 3035, 2007, 156 × 156
    [
      { naturalX: 10, naturalY: 1060, naturalWidth: 1600, naturalHeight: 1071, zoomFactor: 2 },
      { fx: -0.01875, fy: 0.9523809523809523, fw: 0.05, fh: 0.07469654528478058 },
    ], // 6224 × 4168 → 0, 3970, 194 × 198 (clamped)
    [
      { naturalX: 1001, naturalY: 750, naturalWidth: 2000, naturalHeight: 1500, zoomFactor: 1 },
      { fx: 0.4605, fy: 0.44666666666666666, fw: 0.08, fh: 0.10666666666666667 },
    ], // 4000 × 3000 → 1842, 1340, 320 × 320
  ];
  for (const [loupe, fractions] of cases) close(loupeFractionRegion(loupe), fractions);
});

test('higher loupe zoom covers a proportionally smaller region around the same center', () => {
  const loupe = { naturalX: 500, naturalY: 375, naturalWidth: 1000, naturalHeight: 750 };
  const at1 = loupeFractionRegion({ ...loupe, zoomFactor: 1 });
  const at4 = loupeFractionRegion({ ...loupe, zoomFactor: 4 });
  assert.equal(at4.fw, at1.fw / 4);
  assert.equal(at4.fh, at1.fh / 4);
  assert.ok(Math.abs(at4.fx + at4.fw / 2 - 0.5) < 1e-12);
  assert.ok(Math.abs(at4.fy + at4.fh / 2 - 0.5) < 1e-12);
});

test('the fractions do not depend on the displayed size (JPEG or stretched preview)', () => {
  const small = loupeFractionRegion({
    naturalX: 250,
    naturalY: 100,
    naturalWidth: 1000,
    naturalHeight: 750,
    zoomFactor: 2,
  });
  const large = loupeFractionRegion({
    naturalX: 500,
    naturalY: 200,
    naturalWidth: 2000,
    naturalHeight: 1500,
    zoomFactor: 1,
  });
  close(small, large);
});

test('a square over the edge is sent as is; the plugin clamps it', () => {
  const r = loupeFractionRegion({
    naturalX: 2,
    naturalY: 748,
    naturalWidth: 1000,
    naturalHeight: 750,
  });
  assert.ok(r.fx < 0);
  assert.ok(r.fy + r.fh > 1);
});

test('nothing to measure without a usable loupe position', () => {
  const loupe = { naturalX: 10, naturalY: 10, naturalWidth: 100, naturalHeight: 100 };
  assert.equal(loupeFractionRegion(null), null);
  assert.equal(loupeFractionRegion({ ...loupe, naturalWidth: 0 }), null);
  assert.equal(loupeFractionRegion({ ...loupe, naturalHeight: -1 }), null);
  assert.equal(loupeFractionRegion({ ...loupe, naturalX: NaN }), null);
  assert.equal(loupeFractionRegion({ ...loupe, naturalY: Infinity }), null);
});

// ----------------------------------------------------------------- errors

const httpError = (status, data) => ({ response: { status, data } });

test('a 404 or 405 without a plugin code means the plugin predates the route', () => {
  assert.equal(regionStatsErrorCode(httpError(404, '<html>Not Found</html>')), 'unsupported');
  assert.equal(regionStatsErrorCode(httpError(405, '')), 'unsupported');
  assert.equal(regionStatsErrorCode({ regionStatsCode: 'unsupported' }), 'unsupported');
});

test('plugin 1.6.4.0 rejects fractions with invalid-region: treated as an older plugin', () => {
  const body = { success: false, code: 'invalid-region', error: 'x, y, w and h are required' };
  assert.equal(regionStatsErrorCode(httpError(400, body)), 'unsupported');
});

test("the plugin's own error codes are kept, also on a 404", () => {
  const body = (code) => ({ success: false, code, error: 'x' });
  assert.equal(regionStatsErrorCode(httpError(404, body('no-image'))), 'no-image');
  assert.equal(regionStatsErrorCode(httpError(404, body('file-not-found'))), 'file-not-found');
  assert.equal(
    regionStatsErrorCode(httpError(409, body('livestack-save-disabled'))),
    'livestack-save-disabled'
  );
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
  assert.equal(row.clipHigh, '1.06%');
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
