// Browser codes (GeolocationPositionError) and those of the Capacitor plugin on Android and iOS.
const REASONS = {
  1: 'denied',
  3: 'timeout',
  'OS-PLUG-GLOC-0003': 'denied',
  'OS-PLUG-GLOC-0007': 'disabled',
  'OS-PLUG-GLOC-0008': 'denied',
  'OS-PLUG-GLOC-0009': 'disabled',
  'OS-PLUG-GLOC-0010': 'timeout',
  'OS-PLUG-GLOC-0017': 'disabled',
};

/**
 * Why the device gave no position, as the last part of the i18n key under
 * components.setupWizard.location.gpsErrors.
 *
 * @param {{code?: number|string}} error
 * @param {boolean} insecure the page runs in a browser without https; browsers then refuse with
 *   the same code as for a missing permission
 */
export function locationErrorReason(error, insecure) {
  if (insecure) return 'insecure';
  return REASONS[error?.code] ?? 'failed';
}
