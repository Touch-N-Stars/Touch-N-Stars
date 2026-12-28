// The app calls two languages differently than the browser does.
const APP_CODES = { cs: 'cz', zh: 'cn' };

/**
 * The first language the device prefers that the app speaks, 'en' otherwise.
 *
 * @param {readonly string[]} preferred - navigator.languages, for example ['de-AT', 'en']
 * @param {string[]} available - the language codes of the app
 */
export function deviceLanguage(preferred, available) {
  for (const tag of preferred ?? []) {
    const code = String(tag).toLowerCase().split('-')[0];
    const appCode = APP_CODES[code] ?? code;
    if (available.includes(appCode)) return appCode;
  }
  return 'en';
}
