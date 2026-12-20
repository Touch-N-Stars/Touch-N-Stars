import { alignViewToHorizon, projectEquatorial } from '@acocalypso/celestia-atlas';
import { normalizeRaDeg } from './contracts.js';

const rad = Math.PI / 180;

// Average unit vectors so a mosaic crossing 0h stays centred on the fields.
export function panelOverview(panels, width, height) {
  const vectors = panels.map(({ coordinates: { raDeg, decDeg } }) => {
    const r = Math.cos(decDeg * rad);
    return [r * Math.cos(raDeg * rad), r * Math.sin(raDeg * rad), Math.sin(decDeg * rad)];
  });
  const [x, y, z] = vectors.reduce(([a, b, c], [i, j, k]) => [a + i, b + j, c + k], [0, 0, 0]);
  const length = Math.hypot(x, y, z);
  let radius = 0;
  for (const [i, j, k] of vectors) {
    const cosine = (i * x + j * y + k * z) / length;
    // Fields outside the projection hemisphere cannot all fit at once.
    radius = Math.max(radius, Math.acos(Math.max(0, Math.min(1, cosine))));
  }
  // Keep the 48px controls clear of the header and bottom toolbar.
  const toolbarClearance = height <= 448 ? 92 : 132;
  const availableRadius = Math.max(32, height / 2 - toolbarClearance - 24 - 4);
  const scale = width > 0 && height > 0 ? Math.max(1.7, width / (2 * availableRadius)) : 1.7;
  return {
    center: {
      raDeg: normalizeRaDeg(Math.atan2(y, x) / rad),
      decDeg: Math.atan2(z, Math.hypot(x, y)) / rad,
      frame: 'J2000',
    },
    fovDeg: (2 * Math.atan(scale * Math.tan(radius))) / rad,
  };
}

export function projectPanels(panels, { view, observer, coordinateMode }, utcMs, width, height) {
  const projection =
    coordinateMode === 'horizontal' && observer ? alignViewToHorizon(view, observer, utcMs) : view;
  return panels.flatMap((panel) => {
    const point = projectEquatorial(panel.coordinates, projection, width, height);
    return point && point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height
      ? [{ panel, ...point }]
      : [];
  });
}
