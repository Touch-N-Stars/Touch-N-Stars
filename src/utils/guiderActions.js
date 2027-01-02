// Which commands a guider offers in its state. No Vue, no stores.

const ACTIVE = ['Calibrating', 'Guiding', 'LostLock', 'Reacquiring', 'Paused'];
const TAKING_PICTURES = ['Looping', 'Selected'];
const IDLE = ['Stopped', 'Failed', 'Disconnected'];

/** True while stopping would end the guiding, not just the pictures. */
export const isGuidingActive = (state) => ACTIVE.includes(state);

/**
 * The buttons of the bar (`main`, the first one is what comes next) and the ones behind "More".
 * @param {object} guider
 * @param {string} guider.state
 * @param {boolean} [guider.isCalibrated] false: starting calibrates first
 * @param {boolean} [guider.calibrationSlew] the mount is on its way to the calibration position
 * @param {string[]} guider.supports the commands this guider has besides start and stop
 */
export function guiderActions({ state, isCalibrated = true, calibrationSlew = false, supports }) {
  const offered = (...actions) => actions.filter((action) => supports.includes(action));
  if (calibrationSlew) return { main: ['stop'], more: [] };

  const mark = ACTIVE.includes(state) ? offered('mark') : [];
  if (state === 'Paused') return { main: [...offered('resume'), 'stop'], more: mark };
  if (ACTIVE.includes(state)) {
    const whileGuiding = state === 'Guiding' ? offered('dither', 'pause') : [];
    // PHD2 shows how a calibration went also while it runs or has lost the star
    const looks = offered('star', 'calibrationData');
    return { main: ['stop'], more: [...whileGuiding, ...mark, ...looks] };
  }

  const start = isCalibrated ? 'start' : 'calibrate';
  const second = TAKING_PICTURES.includes(state)
    ? ['stop']
    : IDLE.includes(state)
      ? offered('loop')
      : // Not known whether anything runs
        [...offered('loop'), 'stop'];
  return {
    main: [start, ...second],
    more: [
      ...(TAKING_PICTURES.includes(state) ? offered('findStar') : []),
      ...(isCalibrated ? offered('calibrate', 'clearCalibration') : []),
      ...offered('star', 'calibrationAssistant', 'calibrationData'),
    ],
  };
}
