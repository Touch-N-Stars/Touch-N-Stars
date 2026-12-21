// Checks that the action a page is about can be reached without looking for it: inside the screen,
// not scrolled out of its panel, not covered by a bar or an overlay, and large enough to hit with
// a glove. Runs the start page of the simple mode through a night (scripts/lib/rigFixtures.mjs)
// and the pages of the full mode at every screen size the app supports.
import path from 'node:path';
import { openPage } from './chrome.mjs';
import { findPageProblems } from './browserChecks.mjs';
import { RIG_PROFILE_ID, SCENARIOS, nightKey } from './rigFixtures.mjs';

export const ACTION_VIEWPORTS = {
  '320x568': { width: 320, height: 568, mobile: true },
  '360x740': { width: 360, height: 740, mobile: true },
  '390x844': { width: 390, height: 844, mobile: true },
  '430x932': { width: 430, height: 932, mobile: true },
  '844x390': { width: 844, height: 390, mobile: true },
  '768x1024': { width: 768, height: 1024, mobile: true },
  '1024x768': { width: 1024, height: 768, mobile: true },
  '1920x1080': { width: 1920, height: 1080, mobile: false },
};

export const STORE = (id) =>
  `document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('${id}')`;

// Every visible element of an expression's list, with the part of it a finger can reach: a tap
// point counts only when nothing lies over it, which also covers clipping by a scrolling panel.
export const READ_REACH = (elements) => `(() => {
  const reach = (element) => {
    const rect = element.getBoundingClientRect();
    const inset = 4;
    const points = [
      [rect.left + rect.width / 2, rect.top + rect.height / 2],
      [rect.left + inset, rect.top + inset],
      [rect.right - inset, rect.top + inset],
      [rect.left + inset, rect.bottom - inset],
      [rect.right - inset, rect.bottom - inset],
    ];
    // Rounded corners let a corner tap through to the parent, which still belongs to the button.
    return points.filter(([x, y]) => {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return hit && (element.contains(hit) || hit.contains(element)) && insideScrollers(element, x, y);
    }).length;
  };
  const insideScrollers = (element, x, y) => {
    for (let box = element.parentElement; box; box = box.parentElement) {
      if (box === document.body || box === document.documentElement) return true;
      const { overflowY, position } = getComputedStyle(box);
      const rect = box.getBoundingClientRect();
      if (
        /auto|scroll|hidden/.test(overflowY) &&
        (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom)
      ) {
        return false;
      }
      // What is fixed to the screen is not clipped by the boxes it stands in
      if (position === 'fixed') return true;
    }
    return true;
  };
  return ${elements}
    .filter((element) => element.offsetParent)
    .map((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return {
        left: Math.round(left), top: Math.round(top),
        width: Math.round(width), height: Math.round(height),
        reach: reach(element), disabled: element.disabled === true,
      };
    });
})()`;

const READ_ACTION = (label) =>
  READ_REACH(`[...document.querySelectorAll('button, a')]
    .filter((element) => element.innerText?.trim() === ${JSON.stringify(label)})`);

/** What keeps an action from being reached, empty when nothing does. */
export function actionProblems(found, label) {
  if (found.length === 0) return [`"${label}" is missing`];
  const problems = [];
  if (found.length > 1) problems.push(`"${label}" is there ${found.length} times`);
  const [action] = found;
  if (action.reach < 5) {
    problems.push(
      `"${label}" cannot be reached (y ${action.top} to ${action.top + action.height}, ${action.reach} of 5 points)`
    );
  }
  if (action.height < 48 || action.width < 48) {
    problems.push(`"${label}" is too small (${action.width} x ${action.height})`);
  }
  return problems;
}

const READ_PAGE = `({
  text: document.body.innerText,
  scrollWidth: document.documentElement.scrollWidth,
  viewportWidth: innerWidth,
  primaries: [...document.querySelectorAll('.tns-btn-primary')].filter((b) => b.offsetParent).length,
})`;
export const WAIT = (ms) => `new Promise((resolve) => setTimeout(resolve, ${ms}))`;

// The pages of the full mode, each with the action it is about. A page that shows its action
// without help gets no extra bar; this list keeps it that way.
const SHOW_IN_ATLAS = (name) => `(async () => {
  const wait = async (read) => {
    for (let tries = 0; tries < 100; tries++) {
      const found = read();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('The sky atlas did not find ${name}');
  };
  ${STORE('store')}.showSkyAtlas = true;
  const search = await wait(() => document.querySelector('#atlas-search'));
  search.value = '${name}';
  search.dispatchEvent(new Event('input'));
  (await wait(() => document.querySelector('.celestia-atlas-result'))).click();
})()`;
export const PAGE_ACTIONS = [
  { name: 'equipment', route: '/equipment', scenario: 'eight-disconnected', action: 'Connect All' },
  {
    name: 'camera-disconnected',
    route: '/camera',
    scenario: 'eight-disconnected',
    action: 'Open the equipment page',
  },
  { name: 'mount-parked', route: '/mount', scenario: 'mount', action: 'Unpark' },
  { name: 'autofocus', route: '/autofocus', scenario: 'focus', action: 'Start autofocus' },
  { name: 'guider', route: '/guider', scenario: 'guide', action: 'Guide' },
  {
    name: 'framing',
    route: '/framing',
    scenario: 'target',
    // Without a position there is nothing to slew to
    prepare: `${STORE('FramingStore')}.chooseTarget({ Name: 'M 31', RA: 10.6847, Dec: 41.2687 })`,
    action: 'Slew',
  },
  {
    name: 'atlas-target',
    route: '/equipment',
    scenario: 'target',
    prepare: SHOW_IN_ATLAS('M31'),
    action: 'Slew',
  },
  {
    name: 'atlas-target-simple',
    route: '/start',
    scenario: 'target',
    simpleMode: true,
    prepare: SHOW_IN_ATLAS('M31'),
    action: 'Add to plan',
  },
  { name: 'sequence', route: '/sequence', scenario: 'plan-ready', action: 'Start sequence' },
  { name: 'flats', route: '/flats', scenario: 'finished-flats', action: 'Start auto exposure' },
  {
    name: 'flats-multi',
    route: '/flats',
    scenario: 'finished-flats',
    prepare: `${STORE('settings')}.flats.activeMode = 'multi'`,
    action: 'Start Multi Mode',
    // No filter is switched on yet; the bar says so
    disabled: true,
  },
];

/**
 * Opens a page on the rig of a scenario and waits until the app knows its devices.
 * `changes` overrides parts of the scenario; `waitForRig: false` returns before the profile is in.
 */
export async function openRigPage(
  { chrome, backend, rig, initScript },
  { scenario, changes, route, simpleMode, language = 'en', waitForRig = true }
) {
  const { marks, connected, devices } = rig.useScenario(scenario, changes);
  const page = await openPage(chrome.devTools, {
    allowedOrigin: backend.origin,
    viewport: ACTION_VIEWPORTS['390x844'],
    // Pages share their storage: the marks of one scenario must not reach the next, and the setup
    // assistant must not open over a profile without devices.
    initScript: `localStorage.clear(); ${initScript}
      localStorage.setItem('settings', '${JSON.stringify({ language })}');
      localStorage.setItem('setupWizardSeenProfiles', '${JSON.stringify([RIG_PROFILE_ID])}');`,
  });
  await page.navigate(`${backend.origin}${route}`);
  await page.waitFor(`!!document.querySelector('.stage-frame')`, 'the app to connect');
  await page.waitFor(`${STORE('store')}.isPINS`, 'PINS to be detected');
  await page.evaluate(`(() => {
    const settings = ${STORE('settings')};
    settings.setSimpleModeEnabled(${simpleMode});
    for (const [step, mark] of Object.entries(${JSON.stringify(marks)})) {
      settings.setSimpleModeStepMark(${JSON.stringify(nightKey())}, step, mark);
    }
  })()`);
  if (!waitForRig) return page;
  const firstDevice = connected.includes('camera') ? 'cameraInfo' : 'mountInfo';
  await page.waitFor(
    `${STORE('store')}.existingEquipmentList.length === ${devices.length} &&
      ${connected.length === 0 || `${STORE('store')}.${firstDevice}.Connected`}`,
    `the rig of ${scenario}`
  );
  await page.evaluate(WAIT(1000));
  return page;
}

async function tapButton(page, { label, until }) {
  await page.evaluate(
    `[...document.querySelectorAll('button')]
      .find((button) => button.innerText.trim() === ${JSON.stringify(label)}).click()`
  );
  await page.waitFor(
    `document.body.innerText.includes(${JSON.stringify(until)})`,
    `"${until}" after a tap on "${label}"`
  );
}

// One page at every screen size.
export async function checkSizes(page, { name, title, action, disabled = false, screenshotDir }) {
  const failures = [];
  for (const [size, viewport] of Object.entries(ACTION_VIEWPORTS)) {
    await page.setViewport(viewport);
    await page.evaluate(WAIT(300));
    const state = await page.evaluate(READ_PAGE);
    const found = await page.evaluate(READ_ACTION(action));
    const problems = [
      ...findPageProblems({ ...state, exceptions: page.exceptions }),
      ...actionProblems(found, action),
    ];
    if (state.primaries > 1) {
      problems.push(`${state.primaries} buttons look like the main action`);
    }
    if (found[0] && found[0].disabled !== disabled) {
      problems.push(`"${action}" is ${disabled ? 'not ' : ''}disabled`);
    }
    page.exceptions.length = 0;
    await page.screenshot(path.join(screenshotDir, size, `${name}.png`));
    console.log(
      `${problems.length ? 'FAIL' : 'ok  '} ${size} ${title}: ${action} (${found[0] ? `y ${found[0].top}` : 'missing'})`
    );
    problems.forEach((problem) => console.log(`     ${problem}`));
    failures.push(...problems.map((problem) => `${size} ${title}: ${problem}`));
  }
  return failures;
}

// The main action changes in place: the second tap of a double tap must not start the next step.
async function checkDoubleTap(options) {
  const page = await openRigPage(options, { scenario: 'polar', route: '/start', simpleMode: true });
  const atlasOpen = `${STORE('store')}.showSkyAtlas === true`;
  const atOnce = await page.evaluate(`(async () => {
    ${STORE('settings')}.setSimpleModeStepMark(${JSON.stringify(nightKey())}, 'polar', 'done');
    const button = () => document.querySelector('[data-testid="main-action"]');
    for (let tries = 0; tries < 200 && !button().innerText.includes('SkyAtlas'); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    button().click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    return ${atlasOpen};
  })()`);
  await page.evaluate(WAIT(1000));
  await page.evaluate(`document.querySelector('[data-testid="main-action"]').click()`);
  await page.evaluate(WAIT(200));
  const later = await page.evaluate(atlasOpen);
  await page.close();
  const failures = [];
  if (atOnce) failures.push('a double tap starts the next step');
  if (!later) failures.push('the next step cannot be started');
  console.log(`${failures.length ? 'FAIL' : 'ok  '} a double tap stays with the first action`);
  failures.forEach((failure) => console.log(`     ${failure}`));
  return failures.map((failure) => `double tap: ${failure}`);
}

/**
 * @param {object} options
 * @param {{ devTools: object }} options.chrome
 * @param {{ origin: string }} options.backend
 * @param {{ useScenario: (name: string|null) => object }} options.rig
 * @param {string} options.initScript
 * @param {string} options.screenshotDir
 * @param {string[]} [options.only] names of scenarios or pages, all of them by default
 */
export async function checkMainActions({ screenshotDir, only = null, ...options }) {
  const failures = [];
  const wanted = (name) => only === null || only.includes(name);

  // The start page of the simple mode through a whole night
  for (const [scenario, { action, tap }] of Object.entries(SCENARIOS)) {
    if (!wanted(scenario)) continue;
    const page = await openRigPage(options, { scenario, route: '/start', simpleMode: true });
    if (tap) await tapButton(page, tap);
    failures.push(
      ...(await checkSizes(page, {
        name: `start-${scenario}`,
        title: `/start ${scenario}`,
        action,
        screenshotDir,
      }))
    );
    await page.close();
  }

  if (wanted('double-tap')) failures.push(...(await checkDoubleTap(options)));

  for (const { name, prepare, simpleMode = false, ...target } of PAGE_ACTIONS) {
    if (!wanted(name)) continue;
    const page = await openRigPage(options, { ...target, simpleMode });
    if (prepare) {
      await page.evaluate(prepare);
      await page.evaluate(WAIT(1000));
    }
    failures.push(
      ...(await checkSizes(page, { ...target, name: `page-${name}`, title: name, screenshotDir }))
    );
    await page.close();
  }
  options.rig.useScenario(null);
  return failures;
}
