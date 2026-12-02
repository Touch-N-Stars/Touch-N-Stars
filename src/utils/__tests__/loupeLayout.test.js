import test from 'node:test';
import assert from 'node:assert/strict';
import { LOUPE_SIZE } from '../rawImage/regionStats.js';
import {
  LOUPE_STATS_COLUMNS,
  LOUPE_STATS_HEADER_GAP,
  loupePreviewRect,
  loupeRegionOutline,
  loupeStatsColumns,
  loupeStatsPlacement,
  loupeStatsSize,
} from '../loupeLayout.js';

const near = (actual, expected) => {
  for (const key of Object.keys(expected)) {
    assert.ok(Math.abs(actual[key] - expected[key]) < 1e-9, `${key}: ${actual[key]}`);
  }
};

// ----------------------------------------------------------------- preview window

test('the preview sits centered above the finger', () => {
  const rect = loupePreviewRect({ clientX: 400, clientY: 500 }, { width: 1280, height: 800 });
  assert.deepEqual(rect, { left: 320, top: 284, width: LOUPE_SIZE, height: LOUPE_SIZE });
});

test('near the top it flips below the finger, and it stays inside the viewport', () => {
  const viewport = { width: 375, height: 812 };
  assert.equal(loupePreviewRect({ clientX: 187, clientY: 150 }, viewport).top, 206);
  assert.equal(loupePreviewRect({ clientX: 10, clientY: 500 }, viewport).left, 8);
  assert.equal(loupePreviewRect({ clientX: 370, clientY: 500 }, viewport).left, 375 - 160 - 8);
});

// ----------------------------------------------------------------- region outline

const bounds = { left: 10, top: 20, width: 500, height: 375 }; // a 1000 × 750 image at half size
const region = { naturalX: 500, naturalY: 375, naturalWidth: 1000, naturalHeight: 750 };

test('the outline is the loupe square on the image, scaled to the screen', () => {
  near(loupeRegionOutline(region, bounds), { left: 220, top: 167.5, width: 80, height: 80 });
  near(loupeRegionOutline({ ...region, zoomFactor: 4 }, bounds), {
    left: 250,
    top: 197.5,
    width: 20,
    height: 20,
  });
});

test('the outline follows a rotated view (inverse of clientPointToNaturalPoint)', () => {
  // Turned 90°: the 1000 × 750 image shows as 375 × 500 on screen.
  const sideways = { left: 0, top: 0, width: 375, height: 500 };
  const at = { ...region, naturalX: 100, naturalY: 200 };
  // clientPointToNaturalPoint maps (275, 50) back to (100, 200) at 90°.
  near(loupeRegionOutline(at, sideways, 90), { left: 235, top: 10, width: 80, height: 80 });
  near(loupeRegionOutline(at, sideways, -270), { left: 235, top: 10, width: 80, height: 80 });
  // 180°: mirrored in both directions on an unrotated box.
  near(loupeRegionOutline(at, bounds, 180), { left: 420, top: 255, width: 80, height: 80 });
});

test('at the image edge the outline is clipped to the image, like the measured region', () => {
  const corner = loupeRegionOutline({ ...region, naturalX: 2, naturalY: 748 }, bounds);
  near(corner, { left: 10, top: 20 + 374 - 40, width: 41, height: 41 });
});

test('no outline without a position or an image box', () => {
  assert.equal(loupeRegionOutline(null, bounds), null);
  assert.equal(loupeRegionOutline(region, null), null);
  assert.equal(loupeRegionOutline(region, { ...bounds, width: 0 }), null);
  assert.equal(loupeRegionOutline({ ...region, naturalX: NaN }, bounds), null);
  assert.equal(loupeRegionOutline({ ...region, naturalWidth: 0 }, bounds), null);
});

// ----------------------------------------------------------------- statistics overlay

test('the overlay has a fixed size per variant and number of channels', () => {
  assert.deepEqual(loupeStatsSize('compact', 3), { width: 190, height: 78 });
  assert.deepEqual(loupeStatsSize('wide', 3), { width: 278, height: 78 });
  assert.deepEqual(loupeStatsSize('wide', 1), { width: 278, height: 50 });
  // Header line only: no numbers yet, or an error.
  assert.deepEqual(loupeStatsSize('compact', 0), { width: 190, height: 22 });
  assert.deepEqual(
    LOUPE_STATS_COLUMNS.wide.map((c) => c.key),
    ['median', 'mean', 'mad', 'max', 'clipHigh']
  );
});

test('a translated header wider than its column widens that column only', () => {
  // German at 10px monospace: "Mittelwert" 61 px, "Abgeschnitten" 79 px; "Median" fits.
  const german = { median: 37, mean: 61, mad: 19, max: 19, clipHigh: 79 };
  const widths = Object.fromEntries(loupeStatsColumns('wide', german).map((c) => [c.key, c.width]));
  assert.deepEqual(widths, {
    median: 44,
    mean: 61 + LOUPE_STATS_HEADER_GAP,
    mad: 36,
    max: 72,
    clipHigh: 79 + LOUPE_STATS_HEADER_GAP,
  });
  assert.equal(loupeStatsSize('wide', 3, german).width, 278 + (67 - 52) + (85 - 50));
  assert.equal(loupeStatsSize('compact', 3, german).width, 190 + (85 - 50));
  // Fractional widths round up; nothing measured keeps the defaults.
  assert.equal(
    loupeStatsColumns('compact', { median: 40.2 })[0].width,
    41 + LOUPE_STATS_HEADER_GAP
  );
  assert.deepEqual(loupeStatsColumns('compact'), LOUPE_STATS_COLUMNS.compact);
});

const sizes = (rows = 3) => ({
  wide: loupeStatsSize('wide', rows),
  compact: loupeStatsSize('compact', rows),
});
const overlaps = (a, b) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

test('on a wide screen it sits wide beside the preview, on the side with more room', () => {
  const viewport = { width: 1280, height: 800 };
  const toTheRight = loupeStatsPlacement(
    { left: 400, top: 300, width: 160, height: 160 },
    sizes(),
    viewport,
    { x: 480, y: 516 }
  );
  assert.deepEqual(toTheRight, { left: 568, top: 300, variant: 'wide' });

  const toTheLeft = loupeStatsPlacement(
    { left: 900, top: 300, width: 160, height: 160 },
    sizes(),
    viewport,
    { x: 980, y: 516 }
  );
  assert.deepEqual(toTheLeft, { left: 900 - 8 - 278, top: 300, variant: 'wide' });
});

test('a narrow side gets the compact box', () => {
  // Room on the right for 190 px but not for 278 px.
  const placement = loupeStatsPlacement(
    { left: 8, top: 300, width: 160, height: 160 },
    sizes(),
    { width: 400, height: 800 },
    { x: 88, y: 516 }
  );
  assert.deepEqual(placement, { left: 176, top: 300, variant: 'compact' });
});

test('on a phone in portrait it goes above the preview, never over the finger', () => {
  const viewport = { width: 375, height: 812 };
  const finger = { x: 187, y: 500 };
  const anchor = loupePreviewRect({ clientX: finger.x, clientY: finger.y }, viewport);
  const placement = loupeStatsPlacement(anchor, sizes(), viewport, finger);
  assert.deepEqual(placement, { left: 48, top: anchor.top - 8 - 78, variant: 'wide' });
});

test('with the preview flipped below the finger, it goes under the preview', () => {
  const viewport = { width: 375, height: 812 };
  const finger = { x: 187, y: 150 };
  const anchor = loupePreviewRect({ clientX: finger.x, clientY: finger.y }, viewport);
  const placement = loupeStatsPlacement(anchor, sizes(), viewport, finger);
  assert.equal(placement.top, anchor.top + anchor.height + 8);
  const box = { ...placement, ...loupeStatsSize(placement.variant, 3) };
  assert.equal(
    overlaps(box, { left: finger.x - 24, top: finger.y - 24, width: 48, height: 48 }),
    false
  );
  assert.equal(overlaps(box, anchor), false);
});

test('without a finger (after release) the box may sit on either side', () => {
  const viewport = { width: 375, height: 812 };
  const anchor = { left: 107, top: 206, width: 160, height: 160 };
  const placement = loupeStatsPlacement(anchor, sizes(), viewport);
  assert.equal(placement.top, 206 - 8 - 78);
});

test('when nothing fits, the compact box is kept inside the viewport', () => {
  const viewport = { width: 300, height: 250 };
  const placement = loupeStatsPlacement(
    { left: 70, top: 45, width: 160, height: 160 },
    sizes(),
    viewport,
    { x: 150, y: 125 }
  );
  assert.equal(placement.variant, 'compact');
  assert.ok(placement.left >= 8 && placement.left + 190 <= 300 - 8);
  assert.ok(placement.top >= 8 && placement.top + 78 <= 250 - 8);
});
