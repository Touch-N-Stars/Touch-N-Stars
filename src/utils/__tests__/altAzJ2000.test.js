import test from 'node:test';
import assert from 'node:assert/strict';

const { altAzToRaDec, raDecToAltAz } = await import('@/utils/utils');
const { equatorialToAltAz } = await import('@/utils/astronomy');

const LAT = 48;
const LON = 11;

function assertClose(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected} ± ${tolerance}, got ${actual}`
  );
}

test('raDecToAltAz takes J2000 and precesses to the date', () => {
  // Meeus, example 21.b: theta Persei without its proper motion in 2028-11-13 (JDE 2462088.69).
  // J2000 41.054063, +49.227750 -> of date 41.547214, +49.348483
  const date = new Date((2462088.69 - 2440587.5) * 86400000);
  const { altitude, azimuth } = raDecToAltAz(41.054063, 49.22775, LAT, LON, date);
  const expected = equatorialToAltAz(41.547214, 49.348483, date, LAT, LON);
  assertClose(altitude, expected.altDeg, 0.001, 'altitude');
  assertClose(azimuth, expected.azDeg, 0.001, 'azimuth');
});

test('altAzToRaDec inverts raDecToAltAz, so an entered position stays what it was', () => {
  const date = new Date('2026-12-16T20:00:00Z');
  for (const alt of [5, 45, 88]) {
    for (const az of [0.5, 90, 180, 270, 359.5]) {
      const { ra, dec } = altAzToRaDec(alt, az, LAT, LON, date);
      assert.ok(ra >= 0 && ra < 360, `right ascension in range: ${ra}`);
      const back = raDecToAltAz(ra, dec, LAT, LON, date);
      assertClose(back.altitude, alt, 0.0005, `altitude for ${alt}/${az}`);
      assertClose(back.azimuth, az, 0.0005, `azimuth for ${alt}/${az}`);
    }
  }
});
