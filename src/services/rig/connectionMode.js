// Which way the state of the rig and the commands take, see rigConnectionMode in settingsStore.js.

// From this version of the app on the plugin's v3 contract is the normal case, pre-releases included.
// A rig that does not speak v3 is still reached over the old paths.
const FIRST_MAJOR_WITH_V3 = 7;

export const CONNECTION_MODES = ['legacy', 'compare', 'v3'];

let appVersion = '';

/**
 * Called by main.js before anything connects. Handed in rather than imported from '@/version',
 * because the test loader cannot resolve package.json.
 */
export function setAppVersion(version) {
  appVersion = version;
}

/**
 * @param {string | null} [setting] the developer switch
 * @returns {'legacy' | 'compare' | 'v3'} the switch if it is set, otherwise what the version says
 */
export function connectionMode(setting) {
  if (CONNECTION_MODES.includes(setting)) return setting;
  return Number.parseInt(appVersion, 10) >= FIRST_MAJOR_WITH_V3 ? 'v3' : 'legacy';
}

/** What to store for a chosen mode: null for the normal case, so that it goes on following the version. */
export const settingFor = (mode) => (mode === connectionMode() ? null : mode);
