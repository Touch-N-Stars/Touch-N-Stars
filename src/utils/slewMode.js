// How "Go to target" approaches: only slew, slew and center by plate solving, or also turn the
// camera. Stored as the two switches of settingsStore.mount, which PerihelionView uses as well.
export const SLEW_MODES = ['slew', 'center', 'rotate'];

/** The mode in effect. Rotating needs a rotator; without one the rest of the choice counts. */
export function slewMode({ useCenter, useRotate } = {}, hasRotator = false) {
  if (useRotate && hasRotator) return 'rotate';
  return useCenter ? 'center' : 'slew';
}

/** The switches for a mode. NINA centers whenever it rotates. */
export const slewModeSettings = (mode) => ({
  useCenter: mode !== 'slew',
  useRotate: mode === 'rotate',
});
