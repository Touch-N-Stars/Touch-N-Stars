// Whether an object fits into the field of the camera. Pure, so it can be unit tested.

/**
 * @param {{ major: number, minor: number | null } | null} sizeArcmin apparent size of the object
 * @param {{ widthDeg: number, heightDeg: number } | null} fov field of the camera
 * @returns {'fits' | 'larger' | null} null when one of the two is not known. The camera can be
 *   turned, so the long side of the object is compared with the long side of the field.
 */
export function fieldFit(sizeArcmin, fov) {
  const major = Number(sizeArcmin?.major);
  const sides = [Number(fov?.widthDeg), Number(fov?.heightDeg)];
  if (!(major > 0) || !sides.every((side) => side > 0)) return null;
  const minor = sizeArcmin.minor > 0 ? sizeArcmin.minor : major;
  return major <= Math.max(...sides) * 60 && minor <= Math.min(...sides) * 60 ? 'fits' : 'larger';
}
