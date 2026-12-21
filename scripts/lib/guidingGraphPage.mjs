// What the guide graph checks share: opening the app on the simulated PHD2 and finding its parts.
import { openPage } from './chrome.mjs';
import { STORE, WAIT } from './mainActionChecks.mjs';

export const GRAPH = `document.querySelector('[data-testid="guide-graph"]')`;
export const CANVAS = `${GRAPH}.querySelector('canvas')`;
export const BUTTONS = `[...document.querySelectorAll('[data-testid="phd2-buttons"] button')]`;
export const PICTURE = `document.querySelector('[data-testid="phd2-view"] img[alt="PHD2 Live Image"]')`;
export const LEGEND = (id) => `${GRAPH}.querySelector('[data-series="${id}"]')`;
export const PART = (name) => `document.querySelector('[data-testid="guide-graph-${name}"]')`;
export const SEGMENT = (label) =>
  `[...document.querySelectorAll('.tns-status-seg')].find((segment) =>
    segment.querySelector('.chip-label')?.textContent.trim() === ${JSON.stringify(label)})`;

export const viewport = (size) => {
  const [width, height] = size.split('x').map(Number);
  return { width, height, mobile: width < 1500 };
};

const RA_COLOR = [70, 130, 180];
const DEC_COLOR = [220, 20, 60];
export const SERIES = {
  ra: RA_COLOR,
  dec: DEC_COLOR,
  raDuration: RA_COLOR,
  decDuration: DEC_COLOR,
  dither: [255, 165, 0],
};

/** How many pixels of a color the chart shows, so the picture tells whether a series is drawn. */
export const COUNT_PIXELS = (color) => `(() => {
  const canvas = ${CANVAS};
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let count = 0;
  for (let index = 0; index < data.length; index += 4) {
    // The narrower the bars, the fainter they are drawn
    if (data[index + 3] < 40) continue;
    if (${JSON.stringify(color)}.every((value, i) => Math.abs(data[index + i] - value) <= 8)) count++;
  }
  return count;
})()`;

export async function openGuidingPage(
  { chrome, backend, rig, initScript },
  { size, language = 'en' }
) {
  Object.assign(rig.state, { guider: 'phd2', appState: 'Guiding' });
  const page = await openPage(chrome.devTools, {
    allowedOrigin: backend.origin,
    viewport: viewport(size),
    // Runs again on a reload, which has to keep what the app stored
    initScript: `if (!sessionStorage.getItem('started')) {
      localStorage.clear();
      localStorage.setItem('settings', '${JSON.stringify({ language })}');
      localStorage.setItem('setupWizardSeenProfiles', '["guiding-1"]');
      sessionStorage.setItem('started', 'yes');
    }
    ${initScript}`,
  });
  const settle = (ms = 400) => page.evaluate(WAIT(ms));
  return {
    page,
    settle,
    async start(route) {
      await page.navigate(`${backend.origin}${route}`);
      await page.waitFor(`!!document.querySelector('.stage-frame')`, 'the app to connect');
      await page.waitFor(
        `Boolean(${STORE('store')}.isPINS) === ${rig.state.pins} &&
          ${STORE('store')}.guiderInfo.Connected`,
        `the guider on ${rig.state.pins ? 'PINS' : 'NINA'}`
      );
      await settle();
    },
    async click(element) {
      await page.evaluate(`${element}.click()`);
      await settle();
    },
    async go(route) {
      await page.evaluate(
        `document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('${route}')`
      );
      if (route === '/guider' && rig.state.guider === 'phd2') {
        await page.waitFor(`${GRAPH} && ${STORE('statusBarStore')}.guidingPage.tab`, 'PHD2 page');
      }
      await settle();
    },
  };
}
