import test from 'node:test';
import assert from 'node:assert/strict';

const { sortHorizonPoints, horizonAltitudeAt, horizonAreaPath } =
  await import('@/utils/horizonLine');

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual}`);

test('horizonAltitudeAt interpolates linearly between neighbouring points', () => {
  const pts = sortHorizonPoints([
    { az: 180, alt: 30 },
    { az: 90, alt: 10 },
  ]);
  near(horizonAltitudeAt(90, pts), 10);
  near(horizonAltitudeAt(135, pts), 20);
  near(horizonAltitudeAt(180, pts), 30);
});

test('horizonAltitudeAt wraps across north between the last and the first point', () => {
  const pts = sortHorizonPoints([
    { az: 10, alt: 20 },
    { az: 350, alt: 40 },
  ]);
  // 350 → 10 spans 20°, so 0° lies halfway
  near(horizonAltitudeAt(0, pts), 30);
  near(horizonAltitudeAt(360, pts), 30);
  near(horizonAltitudeAt(355, pts), 35);
  near(horizonAltitudeAt(5, pts), 25);
});

test('horizonAltitudeAt handles duplicate azimuths and files that list both 0° and 360°', () => {
  const pts = sortHorizonPoints([
    { az: 0, alt: 45 },
    { az: 0, alt: 45 },
    { az: 180, alt: 15 },
    { az: 360, alt: 45 },
  ]);
  near(horizonAltitudeAt(0, pts), 45);
  near(horizonAltitudeAt(90, pts), 30);
  near(horizonAltitudeAt(270, pts), 30);
  near(horizonAltitudeAt(359.999999, pts), 45 - (0.000001 / 180) * 30);
});

test('no horizon gives no altitude and no path', () => {
  assert.equal(horizonAltitudeAt(10, []), null);
  assert.equal(horizonAltitudeAt(10, sortHorizonPoints([{ az: 5, alt: 3 }])), null);
  const opts = { azMin: 0, azMax: 360, toX: (a) => a, toY: (a) => -a, baseY: 0 };
  assert.equal(horizonAreaPath(undefined, opts), '');
  assert.equal(horizonAreaPath([{ az: 5, alt: 3 }], opts), '');
});

test('horizonAreaPath closes the area along the bottom edge of the azimuth range', () => {
  const pts = [
    { az: 0, alt: 10 },
    { az: 180, alt: 10 },
  ];
  const d = horizonAreaPath(pts, {
    azMin: 100,
    azMax: 102,
    toX: (az) => az,
    toY: (alt) => 100 - alt,
    baseY: 100,
  });
  assert.equal(d, 'M 100 100 L 100 90 L 101 90 L 102 90 L 102 100 Z');
});
