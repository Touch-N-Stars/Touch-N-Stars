// Sky coordinates of a point in a plate-solved picture.

const RAD = Math.PI / 180;

// Degrees on the sky per displayed pixel. The solver's Radius reaches from the middle to a
// corner of the picture it was given, so it fits whatever binning the picture was taken with.
// Pixscale alone does not: it counts the binned pixels, while the camera reports its sensor
// size unbinned. It is only the way out for a solver that gives no radius.
function degreesPerPixel(solve, display, camera) {
  const radius = Number(solve.Radius);
  if (radius > 0) return radius / (Math.hypot(display.width, display.height) / 2);
  const pictureWidth = Number(camera?.XSize) / (Number(camera?.BinX) || 1);
  const scale = (Number(solve.Pixscale) / 3600) * (pictureWidth / display.width);
  return scale > 0 ? scale : null;
}

/**
 * @param {object} solve N.I.N.A.'s PlateSolveResult (coordinates are J2000)
 * @param {{ x: number, y: number }} offset from the middle of the picture in displayed pixels,
 *   x to the right, y downwards
 * @param {{ width: number, height: number }} display size the picture is shown at
 * @param {{ XSize: number, BinX: number }} [camera] only read when the solver gave no radius
 * @returns {{ ra: number, dec: number } | null} degrees, null without a usable solution
 */
export function solvedImagePoint(solve, offset, display, camera) {
  const ra0 = Number(solve?.Coordinates?.RADegrees ?? NaN);
  const dec0 = Number(solve?.Coordinates?.Dec ?? NaN);
  // N.I.N.A. counts the angle the other way round in a mirrored picture.
  const angle = Number(solve?.PositionAngle ?? NaN) * RAD * (solve?.Flipped ? -1 : 1);
  if (![ra0, dec0, angle].every(Number.isFinite) || !(display?.width > 0 && display?.height > 0)) {
    return null;
  }
  const scale = degreesPerPixel(solve, display, camera);
  if (!scale) return null;

  const right = offset.x;
  const up = -offset.y;
  // On the plane tangential to the sky: xi to the east, eta to the north. East is to the left of
  // north, except in a mirrored picture (a star diagonal, an odd number of mirrors).
  const across = right * Math.cos(angle) - up * Math.sin(angle);
  const xi = (solve.Flipped ? across : -across) * scale * RAD;
  const eta = (right * Math.sin(angle) + up * Math.cos(angle)) * scale * RAD;

  const sin0 = Math.sin(dec0 * RAD);
  const cos0 = Math.cos(dec0 * RAD);
  const depth = cos0 - eta * sin0;
  const ra = ra0 + Math.atan2(xi, depth) / RAD;
  const dec = Math.atan2(sin0 + eta * cos0, Math.hypot(xi, depth)) / RAD;
  return { ra: ((ra % 360) + 360) % 360, dec };
}
