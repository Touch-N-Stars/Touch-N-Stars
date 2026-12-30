import { altAzToRaDec } from '@/utils/utils';

// 2° off zenith keeps the tube practically upright for a flat panel, while the
// target still is about 12 minutes (at mid latitudes) away from the meridian, so
// small clock, site or alignment errors do not put it on the wrong pier side.
export const FLAT_ZENITH_ALTITUDE_DEG = 88;

/**
 * Where the flat assistant slews to near the zenith.
 * @param {'EAST'|'WEST'} options.altitudeSite - pier side as in NINA's flat wizard: WEST
 *   points slightly east of the zenith, EAST slightly west of it
 * @returns {{ ra: number, dec: number }} degrees in J2000, as the mount slew endpoint expects
 */
export function flatZenithCoordinates({ altitudeSite, latDeg, lonDeg, date }) {
  const azDeg = altitudeSite === 'WEST' ? 90 : 270;
  return altAzToRaDec(FLAT_ZENITH_ALTITUDE_DEG, azDeg, latDeg, lonDeg, date);
}
