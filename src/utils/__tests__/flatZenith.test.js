import test from 'node:test';
import assert from 'node:assert/strict';

const { flatZenithCoordinates } = await import('@/utils/flatZenith');
const { equatorialToAltAz, toRad } = await import('@/utils/astronomy');

// Independent check of the epoch: the short annual precession formula (Meeus, chapter 21),
// J2000 -> date. Good to well below 0.02° over a few decades away from the poles.
function j2000ToDate({ ra: raDeg, dec: decDeg }, date) {
  const years = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / (365.25 * 86400000);
  const m = 46.124 / 3600;
  const n = 20.043 / 3600;
  const ra = toRad(raDeg);
  return {
    raDeg: raDeg + years * (m + n * Math.sin(ra) * Math.tan(toRad(decDeg))),
    decDeg: decDeg + years * n * Math.cos(ra),
  };
}

const SITES = [
  [48, 11],
  [-33, 151],
  [5, -70],
];

for (const [altitudeSite, expectedAz] of [
  ['WEST', 90],
  ['EAST', 270],
]) {
  test(`pier side ${altitudeSite} ends 2 degrees off the zenith at azimuth ${expectedAz}`, () => {
    for (const [latDeg, lonDeg] of SITES) {
      // Spread over the day: the precession error depends on the right ascension.
      for (const hour of ['00', '06', '12', '18']) {
        const date = new Date(`2026-12-16T${hour}:00:00Z`);
        const target = flatZenithCoordinates({ altitudeSite, latDeg, lonDeg, date });
        const ofDate = j2000ToDate(target, date);
        const { altDeg, azDeg } = equatorialToAltAz(
          ofDate.raDeg,
          ofDate.decDeg,
          date,
          latDeg,
          lonDeg
        );
        const where = `lat ${latDeg}, ${hour} UTC`;
        assert.ok(Math.abs(altDeg - 88) < 0.02, `altitude ${altDeg} at ${where}`);
        // 1° of azimuth is only 0.035° on the sky this close to the zenith
        assert.ok(Math.abs(azDeg - expectedAz) < 1, `azimuth ${azDeg} at ${where}`);
      }
    }
  });
}
