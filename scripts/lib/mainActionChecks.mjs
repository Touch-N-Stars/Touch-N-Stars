// Checks that the action a page is about can be reached without looking for it: inside the screen,
// not scrolled out of its panel, not covered by a bar or an overlay, and large enough to hit with
// a glove. Runs the start page of the simple mode through a night (scripts/lib/rigFixtures.mjs)
// and the pages of the full mode at every screen size the app supports.
import path from 'node:path';
import { openPage } from './chrome.mjs';
import { findPageProblems } from './browserChecks.mjs';
import {
  FLAT_RUN_FAILED,
  FLAT_RUN_RUNNING,
  RIG_PROFILE_ID,
  SCENARIOS,
  guiding,
  nightKey,
  otherGuider,
  withDevice,
  withDome,
} from './rigFixtures.mjs';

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
      if (!/auto|scroll|hidden/.test(getComputedStyle(box).overflowY)) continue;
      const rect = box.getBoundingClientRect();
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return false;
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
  { name: 'polar', route: '/polar-alignment', scenario: 'plan-ready', action: 'Start Alignment' },
  {
    name: 'autofocus',
    route: '/autofocus',
    scenario: 'focus',
    // Loaded directly, the page starts on its settings when the focuser is not known in time
    prepare: `document.querySelector('.subnav-button').click()`,
    action: 'Start autofocus',
  },
  {
    name: 'atlas-target',
    route: '/equipment',
    scenario: 'target',
    prepare: SHOW_IN_ATLAS('M31'),
    action: 'Go to target\nslew only',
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
  { name: 'flats', route: '/flats', scenario: 'finished-flats', action: 'Take 20 flats' },
  {
    name: 'flats-no-filter',
    route: '/flats',
    scenario: 'finished-flats',
    prepare: `${STORE('settings')}.flats.setup = {
      light: 'tablet', adjust: 'exposure', keepClosed: false, filterIds: [], configs: {},
    }`,
    action: 'Take 0 flats',
    // The bar says that a filter has to be chosen
    disabled: true,
  },
  {
    name: 'flats-running',
    route: '/flats',
    scenario: 'finished-flats',
    changes: { flatRun: FLAT_RUN_RUNNING },
    prepare: `${STORE('imageStore')}.imageData = '/v2/api/image/0'`,
    action: 'Stop',
  },
  {
    name: 'flats-failed',
    route: '/flats',
    scenario: 'finished-flats',
    changes: { flatRun: FLAT_RUN_FAILED },
    // The result only shows on a device that saw the run
    settings: { openFlatRunIds: [FLAT_RUN_FAILED.RunId] },
    action: 'Repeat unfinished filters',
  },
  { name: 'guider', route: '/guider', scenario: 'target', action: 'Start guiding' },
  {
    name: 'guider-uncalibrated',
    route: '/guider',
    scenario: 'guide',
    action: 'Calibrate and start',
  },
  {
    name: 'guider-guiding',
    route: '/guider',
    scenario: 'target',
    changes: guiding(),
    action: 'Stop',
  },
  {
    name: 'guider-graph',
    route: '/guider',
    scenario: 'target',
    changes: guiding(),
    // The dashboard of a large screen has neither the tab nor the gear
    prepare: `(async () => {
      [...document.querySelectorAll('[role="tab"]')]
        .find((tab) => tab.innerText.trim() === 'Graph').click();
      await new Promise((resolve) => setTimeout(resolve, 300));
      document.querySelector('[data-testid="native-guider-graph-settings"]').click();
    })()`,
    action: 'Stop',
  },
  {
    name: 'guider-paused',
    route: '/guider',
    scenario: 'target',
    changes: guiding(7.2, { state: 'Paused' }),
    action: 'Resume',
  },
  {
    name: 'guider-phd2',
    route: '/guider',
    scenario: 'target',
    changes: otherGuider('Looping'),
    action: 'Start guiding',
  },
  {
    name: 'guider-phd2-guiding',
    route: '/guider',
    scenario: 'target',
    changes: otherGuider('Guiding'),
    action: 'Stop',
  },
  {
    name: 'guider-other',
    route: '/guider',
    scenario: 'target',
    changes: otherGuider('Stopped', 'MGEN3'),
    action: 'Start guiding',
  },
  { name: 'dome', route: '/dome', scenario: 'target', changes: withDome(), action: 'Open shutter' },
  {
    name: 'dome-following',
    route: '/dome',
    scenario: 'target',
    changes: withDome({ ShutterStatus: 'ShutterOpen', IsFollowing: true, IsSynchronized: true }),
    action: 'Close shutter',
  },
  {
    name: 'dome-moving',
    route: '/dome',
    scenario: 'target',
    changes: withDome({ ShutterStatus: 'ShutterOpening' }),
    action: 'Stop',
  },
  {
    name: 'dome-error',
    route: '/dome',
    scenario: 'target',
    changes: withDome({ ShutterStatus: 'ShutterError' }),
    action: 'Close shutter',
  },
  {
    name: 'rotator',
    route: '/rotator',
    scenario: 'target',
    action: 'Move',
  },
  {
    name: 'rotator-moving',
    route: '/rotator',
    scenario: 'target',
    changes: { rotator: { IsMoving: true } },
    action: 'Stop',
  },
  {
    name: 'flat-panel',
    route: '/flat',
    scenario: 'target',
    changes: {
      flatPanel: {
        SupportsOpenClose: true,
        SupportsOnOff: true,
        CoverState: 'Closed',
        LightOn: true,
        Brightness: 80,
      },
    },
    action: 'Open cover',
  },
];

/**
 * Opens a page on the rig of a scenario and waits until the app knows its devices.
 * `changes` overrides parts of the scenario; `waitForRig: false` returns before the profile is in.
 */
export async function openRigPage(
  { chrome, backend, rig, initScript },
  { scenario, changes, route, simpleMode, language = 'en', settings = {}, waitForRig = true }
) {
  const { marks, connected, devices } = rig.useScenario(scenario, changes);
  const page = await openPage(chrome.devTools, {
    allowedOrigin: backend.origin,
    viewport: ACTION_VIEWPORTS['390x844'],
    // Pages share their storage: the marks of one scenario must not reach the next, and the setup
    // assistant must not open over a profile without devices.
    initScript: `localStorage.clear(); ${initScript}
      localStorage.setItem('settings', '${JSON.stringify({ language, ...settings })}');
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
  const measure = async () => {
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
    return { found, problems };
  };
  for (const [size, viewport] of Object.entries(ACTION_VIEWPORTS)) {
    await page.setViewport(viewport);
    await page.evaluate(WAIT(300));
    // On a busy machine the layout takes longer to settle, so only a problem that stays counts
    const deadline = Date.now() + 3000;
    let { found, problems } = await measure();
    while (problems.length > 0 && Date.now() < deadline) {
      await page.evaluate(WAIT(200));
      ({ found, problems } = await measure());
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

// A plan that slews and guides but never exposes is not ready, and starts only after a question.
async function checkNoExposures({ screenshotDir, ...options }) {
  const failures = [];
  const expect = (ok, text) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} no exposures: ${text}`);
    if (!ok) failures.push(`no exposures: ${text}`);
  };
  const tap = (page, label) =>
    page.evaluate(
      `[...document.querySelectorAll('button')]
        .find((button) => button.innerText.trim() === ${JSON.stringify(label)}).click()`
    );
  const dialog = `document.querySelector('[data-testid="preflight-warnings"]')`;
  const sent = `performance.getEntriesByType('resource')
    .filter(({ name }) => name.includes('/sequence/start')).length`;

  for (const route of ['/overview', '/sequence']) {
    const page = await openRigPage(options, {
      scenario: 'plan-incomplete',
      route,
      simpleMode: false,
    });
    if (route === '/overview') {
      expect(
        (await page.evaluate(
          `document.querySelector('[data-testid="overview-step-noExposures"]')?.dataset.state`
        )) === 'warn',
        'the overview says so before the start'
      );
    }
    // A turn of the phone rebuilds the page and answers "no", so one size after the other
    for (const size of ['844x390', '320x568', '390x844']) {
      await page.setViewport(ACTION_VIEWPORTS[size]);
      await page.evaluate(WAIT(300));
      if (!(await page.evaluate(`!!${dialog}`))) await tap(page, 'Start sequence');
      await page.waitFor(`!!${dialog}`, `the question on ${route}`);
      await page.evaluate(WAIT(400));
      const reachable = await page.evaluate(`[...${dialog}.querySelectorAll('button')]
        .every((button) => {
          const { left, top, width, height } = button.getBoundingClientRect();
          return button.contains(
            document.elementFromPoint(left + width / 2, top + height / 2)
          );
        })`);
      expect(reachable, `${route} both answers can be tapped at ${size}`);
      expect((await page.evaluate(sent)) === 0, `${route} asks before it starts at ${size}`);
      await page.screenshot(path.join(screenshotDir, size, `no-exposures-${route.slice(1)}.png`));
    }
    if (route === '/overview') {
      await page.evaluate(`document.querySelector('[data-testid="preflight-edit"]').click()`);
      await page.waitFor(`location.pathname === '/sequence' && !${dialog}`, 'the sequence page');
      expect((await page.evaluate(sent)) === 0, 'opening the sequence starts nothing');
    } else {
      await tap(page, 'Start anyway');
      await page.waitFor(`${sent} === 1`, 'the start after the question');
    }
    await page.close();
  }
  return failures;
}

// The value of a switch follows the device, but not below the typing finger.
async function checkSwitchValue({ screenshotDir, ...options }) {
  const failures = [];
  const expect = (ok, text) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} switch value: ${text}`);
    if (!ok) failures.push(`switch value: ${text}`);
  };
  const dewHeater = (Value) => ({
    switches: [
      { Name: 'Dew heater', Description: '', Minimum: 0, Maximum: 100, Value },
      { Name: '12 V output 1', Description: 'Camera', Minimum: 0, Maximum: 1, Value: 1 },
    ],
    gauges: [
      { Name: 'Input voltage', Description: 'Input voltage', Value: 12.300000190734863 },
      { Name: 'Current', Description: 'All outputs', Value: 1.5 },
    ],
  });
  const page = await openRigPage(options, {
    scenario: 'target',
    route: '/switch',
    simpleMode: false,
    changes: { ...withDevice('switch'), ...dewHeater(30) },
  });
  const field = `document.querySelector('input[id^="switch-value"]')`;
  const shows = (value) => `Number(${field}?.value) === ${value}`;
  const polled = (value) =>
    page.waitFor(
      `${STORE('store')}.switchInfo.WritableSwitches[0].Value === ${value}`,
      `the value ${value} from the device`
    );
  await page.waitFor(shows(30), 'the value of the device');
  for (const size of ['390x844', '844x390']) {
    await page.setViewport(ACTION_VIEWPORTS[size]);
    await page.evaluate(WAIT(200));
    await page.screenshot(path.join(screenshotDir, size, 'switch.png'));
  }
  Object.assign(options.rig.current(), dewHeater(55));
  await polled(55);
  await page.evaluate(WAIT(200));
  expect(await page.evaluate(shows(55)), 'follows a change on the device');

  await page.evaluate(`${field}.dispatchEvent(new Event('focus'))`);
  Object.assign(options.rig.current(), dewHeater(70));
  await polled(70);
  await page.evaluate(WAIT(200));
  expect(await page.evaluate(shows(55)), 'stays while someone types');
  await page.evaluate(`${field}.dispatchEvent(new Event('blur'))`);
  await page.evaluate(WAIT(200));
  expect(await page.evaluate(shows(70)), 'catches up afterwards');
  await page.close();
  return failures;
}

// The filter page: one line per filter, the values behind a tap, and the way back to the default.
async function checkFilterSettings({ screenshotDir, ...options }) {
  const failures = [];
  const expect = (ok, text) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} filter settings: ${text}`);
    if (!ok) failures.push(`filter settings: ${text}`);
  };
  const page = await openRigPage(options, {
    scenario: 'target',
    route: '/filterwheel',
    simpleMode: false,
  });
  const list = `document.querySelector('[data-testid="filter-list"]')`;
  const rows = `[...${list}.querySelectorAll('button[aria-expanded]')]`;
  await page.waitFor(`${list} && ${rows}.length === 3`, 'a line per filter');
  const text = await page.evaluate(`${list}.innerText`);
  expect(
    text.includes('Offset +12 · AF 12 s') && text.includes('AF 4 s (default)'),
    'a line shows the values'
  );
  await page.screenshot(path.join(screenshotDir, '390x844', 'filters.png'));

  const useDefault = (index) =>
    `!!document.querySelector('[data-testid="filter-default-${index}"]')`;
  await page.evaluate(`${rows}[0].click()`);
  await page.evaluate(WAIT(200));
  expect(!(await page.evaluate(useDefault(0))), 'a filter on the default offers no way back');
  await page.evaluate(`${rows}[1].click()`);
  await page.evaluate(WAIT(200));
  expect(await page.evaluate(useDefault(1)), 'a time of its own can go back to the default');
  // The app builds the page anew when the screen turns, which closes the filter
  const slot = `document.querySelector('[data-testid="filter-slot-1"]')`;
  const openHa = async (size) => {
    await page.setViewport(ACTION_VIEWPORTS[size]);
    await page.evaluate(WAIT(500));
    await page.waitFor(`${list} && ${rows}.length === 3`, 'the filters');
    if (!(await page.evaluate(`!!${slot}`))) await page.evaluate(`${rows}[1].click()`);
    await page.waitFor(`!!${slot}`, 'the open filter');
    await page.evaluate(`${slot}.scrollIntoView({ block: 'center' })`);
    await page.evaluate(WAIT(200));
  };
  for (const size of ['320x568', '390x844', '844x390', '1024x768']) {
    await openHa(size);
    await page.screenshot(path.join(screenshotDir, size, 'filter-open.png'));
    const problems = findPageProblems({
      ...(await page.evaluate(READ_PAGE)),
      exceptions: page.exceptions,
    });
    expect(problems.length === 0, `${size} ${problems.join(', ') || 'without problems'}`);
  }

  await openHa('390x844');
  await page.evaluate(`(() => {
    ${slot}.value = '0';
    ${slot}.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await page.waitFor(`${STORE('toastStore')}.isConfirmation`, 'the question before a swap');
  const question = await page.evaluate(`${STORE('toastStore')}.message`);
  expect(/^Ha moves to position 1, L to position 2/.test(question), 'asks before two filters swap');
  expect(await page.evaluate(`${slot}.value === '1'`), 'the filter stays until the answer');
  await page.evaluate(WAIT(300));
  await page.screenshot(path.join(screenshotDir, '390x844', 'filter-swap.png'));
  await page.close();
  return failures;
}

// The settings page: overview and search, every area, two panes, simple mode, with and without PINS.
async function checkSettings({ screenshotDir, ...options }) {
  const failures = [];
  const expect = (ok, text) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} settings: ${text}`);
    if (!ok) failures.push(`settings: ${text}`);
  };
  const byId = (id) => `document.querySelector('[data-testid="settings-${id}"]')`;
  const IDS = `[...document.querySelectorAll('[data-testid^="settings-area-"]')]
    .map((entry) => entry.dataset.testid.replace('settings-area-', ''))`;
  const TITLE_ON_TOP = `(() => {
    const top = ${byId('content')}.firstElementChild.getBoundingClientRect().top;
    return top >= 0 && top < innerHeight / 2;
  })()`;
  const FITS = `document.documentElement.scrollWidth <= document.documentElement.clientWidth`;
  const target = { scenario: 'target', route: '/settings', simpleMode: false };
  const click = async (page, id) => {
    await page.evaluate(`${byId(id)}.click()`);
    await page.evaluate(WAIT(200));
  };
  const openAt = async (size, options_) => {
    const page = await openRigPage(options, { ...target, ...options_ });
    await page.setViewport(ACTION_VIEWPORTS[size]);
    await page.evaluate(WAIT(400));
    return page;
  };
  const shoot = (page, size, name) =>
    page.screenshot(path.join(screenshotDir, size, `settings-${name}.png`));

  for (const size of ['320x568', '1024x768']) {
    const twoPanes = size === '1024x768';
    const page = await openAt(size);
    await shoot(page, size, 'overview');
    const ids = await page.evaluate(IDS);
    expect(ids.length === 17, `lists every area at ${size} (${ids.length})`);
    const bad = [];
    for (const id of ids) {
      if (!twoPanes) await page.evaluate(`${byId(`area-${id}`)}.scrollIntoView()`);
      const before = await page.evaluate('Math.round(scrollY)');
      await click(page, `area-${id}`);
      const state = await page.evaluate(`({
        onTop: ${TITLE_ON_TOP},
        fits: ${FITS},
        filled: ${byId('content')}.innerText.trim().split('\\n').length > 1,
      })`);
      if (!state.onTop || !state.fits || !state.filled) bad.push(`${id} ${JSON.stringify(state)}`);
      if (twoPanes) continue;
      await click(page, 'back');
      const after = await page.evaluate('Math.round(scrollY)');
      if (Math.abs(after - before) > 2) bad.push(`${id} scrolls from ${before} to ${after}`);
    }
    expect(bad.length === 0, `every area opens at its top and fits at ${size} ${bad.join(', ')}`);
    if (twoPanes) {
      // The end of the list has to be reachable without scrolling the page, also beside a long area
      for (const id of ['power', 'meridianFlip']) {
        await click(page, `area-${id}`);
        const reachable = await page.evaluate(`(() => {
          const list = ${byId('overview')};
          const entry = ${byId('area-power')};
          list.scrollTop = list.scrollHeight;
          const { left, bottom } = entry.getBoundingClientRect();
          return entry.contains(document.elementFromPoint(left + 40, bottom - 4));
        })()`);
        expect(reachable, `the status bar leaves the end of the list free beside ${id}`);
      }
    }
    await shoot(page, size, 'last');
    await page.close();
  }

  let page = await openAt('390x844');
  await page.evaluate(`(() => {
    const field = ${byId('search')}.querySelector('input');
    field.value = 'samba';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.evaluate(WAIT(300));
  await shoot(page, '390x844', 'search');
  await page.evaluate(`${byId('results')}.querySelector('button').click()`);
  await page.evaluate(WAIT(300));
  expect(
    (await page.evaluate(`${byId('content')}.innerText`)).includes('Samba'),
    'a search result opens its area'
  );
  await page.close();

  page = await openAt('390x844', { simpleMode: true });
  const simple = await page.evaluate(IDS);
  expect(
    simple.includes('network') && !simple.includes('plugins') && !simple.includes('indi'),
    'the simple mode leaves out the expert areas'
  );
  await page.close();

  page = await openAt('390x844', { route: '/switch' });
  await page.evaluate(`(() => {
    ${STORE('store')}.isPINS = false;
    document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('/settings');
  })()`);
  await page.waitFor(`!!${byId('overview')}`, 'the overview');
  const windows = await page.evaluate(IDS);
  expect(
    windows.includes('equipment') && !windows.includes('network'),
    'without PINS its areas are left out'
  );
  await page.close();
  return failures;
}

// The settings of the built-in guider: an overview, one group at a time, one control open.
async function checkGuiderSettings({ screenshotDir, ...options }) {
  const failures = [];
  const expect = (ok, text) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} guider settings: ${text}`);
    if (!ok) failures.push(`guider settings: ${text}`);
  };
  const byId = (id) => `document.querySelector('[data-testid="native-guider-${id}"]')`;
  const target = {
    scenario: 'target',
    route: '/guider?tab=settings',
    simpleMode: false,
    changes: {
      guiderSettings: {
        RaAlgorithm: 'Hysteresis',
        DecAlgorithm: 'ResistSwitch',
        RaAggression: '0.65',
        BacklashCompensation: 'true',
      },
    },
  };
  let page = await openRigPage(options, target);
  const click = async (id) => {
    await page.evaluate(`${byId(id)}.click()`);
    await page.evaluate(WAIT(300));
  };
  const text = (id) => page.evaluate(`${byId(id)}?.innerText ?? ''`);
  const search = async (query) => {
    await page.evaluate(`(() => {
      const field = ${byId('settings-search')}.querySelector('input');
      field.value = ${JSON.stringify(query)};
      field.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await page.evaluate(WAIT(300));
  };
  const shoot = async (name) => {
    for (const size of ['390x844', '320x568', '844x390', '1024x768']) {
      if (!ACTION_VIEWPORTS[size]) continue;
      await page.setViewport(ACTION_VIEWPORTS[size]);
      await page.evaluate(WAIT(400));
      const wide = await page.evaluate(
        `document.documentElement.scrollWidth > document.documentElement.clientWidth`
      );
      expect(!wide, `${name} fits the width at ${size}`);
      await page.screenshot(path.join(screenshotDir, size, `guider-settings-${name}.png`));
    }
    await page.setViewport(ACTION_VIEWPORTS['390x844']);
    await page.evaluate(WAIT(400));
  };

  await page.setViewport(ACTION_VIEWPORTS['390x844']);
  await page.waitFor(`!!${byId('settings-overview')}`, 'the overview');
  expect(
    (await text('group-Algorithms')).includes('changed'),
    'the overview counts changed values'
  );
  await shoot('overview');

  await page.evaluate(
    `[...document.querySelectorAll('[role="tab"]')]
      .find((tab) => tab.innerText.trim() === 'Advanced').click()`
  );
  await click('group-Algorithms');
  expect(!(await text('settings-overview')), 'the group takes the place of the overview');
  const input = `document.querySelectorAll('[data-testid^="native-guider-row-"] input').length`;
  expect((await page.evaluate(input)) === 0, 'every control is closed at first');
  await page.evaluate(`${byId('row-RaAggression')}.querySelector('button').click()`);
  await page.evaluate(WAIT(300));
  expect((await page.evaluate(input)) === 1, 'a tap opens one control');
  expect((await text('row-RaAggression')).includes('0.7'), 'offers the way back to the default');
  await shoot('group');

  await click('settings-back');
  expect(Boolean(await text('settings-overview')), 'back leads to the overview');
  await search('min move');
  expect(Boolean(await text('row-RaMinMove')), 'the search knows the words of PHD2');
  await shoot('search');
  await search('');
  await click('group-Camera');
  await shoot('camera');
  await click('settings-back');
  await click('group-Dither');
  await shoot('dither');

  await page.evaluate(`document.querySelector('#app').__vue_app__.config.globalProperties
    .$router.push('/switch')`);
  await page.waitFor(`location.pathname === '/switch'`, 'another page');
  await page.evaluate(`document.querySelector('#app').__vue_app__.config.globalProperties
    .$router.push('/guider')`);
  await page.evaluate(WAIT(800));
  expect(Boolean(await page.evaluate(`!!${byId('settings-back')}`)), 'the tab is remembered');
  await page.close();

  // The longest texts
  for (const language of ['de', 'uk']) {
    page = await openRigPage(options, { ...target, language });
    await page.setViewport(ACTION_VIEWPORTS['390x844']);
    await page.waitFor(`!!${byId('group-Algorithms')}`, `the overview in ${language}`);
    await shoot(`overview-${language}`);
    await click('group-Algorithms');
    await shoot(`group-${language}`);
    await page.close();
  }
  return failures;
}

// Opening asks, closing only while the mount is not parked, stopping never; and a shutter that
// does not move although N.I.N.A. said yes is not shown as a success.
async function checkDomeCommands({ screenshotDir, ...options }) {
  const failures = [];
  const expect = (ok, text) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} dome commands: ${text}`);
    if (!ok) failures.push(`dome commands: ${text}`);
  };
  const { rig } = options;
  const toast = `${STORE('toastStore')}`;
  const tap = (page, label) =>
    page.evaluate(
      `[...document.querySelectorAll('button')].filter((button) => button.offsetParent)
        .findLast((button) => button.innerText.trim() === ${JSON.stringify(label)}).click()`
    );
  const sent = () => rig.current().domeCommands.join(', ');
  const open = (scenario, dome) =>
    openRigPage(options, { scenario, route: '/dome', simpleMode: false, changes: withDome(dome) });

  let page = await open('target', {});
  await tap(page, 'Open shutter');
  await page.waitFor(`${toast}.isConfirmation`, 'the question before opening');
  await page.evaluate(WAIT(400));
  expect(sent() === '', 'nothing is sent before the answer');
  await page.screenshot(path.join(screenshotDir, '390x844', 'dome-question.png'));
  await tap(page, 'Open shutter');
  await page.evaluate(WAIT(500));
  expect(sent() === 'open', 'opens after the answer');
  await page.waitFor(
    `!!document.querySelector('[data-testid="dome-unanswered"]')`,
    'the note that the shutter does not move',
    40000
  );
  await page.screenshot(path.join(screenshotDir, '390x844', 'dome-unanswered.png'));
  rig.current().dome = { ShutterStatus: 'ShutterOpening' };
  await page.waitFor(
    `!document.querySelector('[data-testid="dome-unanswered"]')`,
    'the note to go once it moves'
  );
  await tap(page, 'Stop');
  await page.evaluate(WAIT(300));
  expect(sent() === 'open, stop', 'stops without a question');
  await page.close();

  page = await open('target', { ShutterStatus: 'ShutterOpen' });
  await tap(page, 'Close shutter');
  await page.waitFor(`${toast}.isConfirmation`, 'the question with the mount not parked');
  await page.evaluate(WAIT(400));
  await tap(page, 'Cancel');
  await page.evaluate(WAIT(300));
  expect(sent() === '', 'does not close after "Cancel"');
  await tap(page, 'Turn');
  await page.evaluate(WAIT(500));
  expect(sent() === 'slew 182', `turns to the azimuth shown (${sent()})`);
  await page.close();

  page = await open('mount', { ShutterStatus: 'ShutterOpen' });
  await tap(page, 'Close shutter');
  await page.evaluate(WAIT(500));
  expect(sent() === 'close', 'closes at once with the mount parked');
  await page.close();
  return failures;
}

// Stopping the guider asks only during a sequence, and a refused stop says so.
async function checkGuiderStop({ screenshotDir, ...options }) {
  const failures = [];
  const expect = (ok, text) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} guider stop: ${text}`);
    if (!ok) failures.push(`guider stop: ${text}`);
  };
  const toast = STORE('toastStore');
  const button = (action) => `document.querySelector('[data-testid="guider-${action}"]')`;
  const tap = async (page, action) => {
    await page.waitFor(`!!${button(action)}`, `the ${action} button`);
    await page.evaluate(`${button(action)}.click()`);
    await page.evaluate(WAIT(500));
  };
  const open = (changes) =>
    openRigPage(options, { scenario: 'target', route: '/guider', simpleMode: false, changes });
  // The built-in guider is driven by POST, which the fake backend does not answer
  const sent = async (page) => {
    const posted = await page.evaluate(`performance.getEntriesByType('resource')
      .map(({ name }) => name.match(/internal-guider\\/(stop|start-guiding)/)?.[1])
      .filter(Boolean)`);
    return [...posted, ...options.rig.current().guiderCommands].join(', ');
  };

  // One guider each: the built-in one, then one that N.I.N.A. drives
  for (const [name, changes] of [
    ['built-in', guiding()],
    ['other', otherGuider('Guiding', 'MGEN3')],
  ]) {
    let page = await open(changes);
    await tap(page, 'stop');
    expect((await sent(page)) === 'stop', `${name}: stops at once without a sequence`);
    if (name === 'other') {
      const message = await page.evaluate(`${toast}.message`);
      expect(message === 'The guider does not answer', `${name}: says why the stop was refused`);
    }
    await page.close();

    page = await open(changes);
    await page.evaluate(`${STORE('sequenceStore')}.stopFetching()`);
    await page.evaluate(`${STORE('sequenceStore')}.sequenceRunning = true`);
    await tap(page, 'stop');
    expect(await page.evaluate(`${toast}.isConfirmation`), `${name}: asks during a sequence`);
    expect((await sent(page)) === '', `${name}: sends nothing before the answer`);
    await page.close();
  }

  const page = await open({});
  await tap(page, 'more');
  await page.screenshot(path.join(screenshotDir, '390x844', 'guider-more.png'));
  await tap(page, 'calibrate');
  expect((await sent(page)) === '', 'a recalibration opens its dialog first');
  await page.screenshot(path.join(screenshotDir, '390x844', 'guider-calibrate.png'));
  await page.close();
  return failures;
}

// Checks with a flow of their own; the slow ones first, see shard() in browserTestParts.mjs
const FLOW_CHECKS = {
  'guider-settings': checkGuiderSettings,
  'dome-commands': checkDomeCommands,
  settings: checkSettings,
  'guider-stop': checkGuiderStop,
  'no-exposures': checkNoExposures,
  'double-tap': checkDoubleTap,
  'switch-value': checkSwitchValue,
  'filter-settings': checkFilterSettings,
};

export const MAIN_ACTION_NAMES = [
  ...new Set([
    ...Object.keys(FLOW_CHECKS),
    ...Object.keys(SCENARIOS),
    ...PAGE_ACTIONS.map(({ name }) => name),
  ]),
];

/**
 * @param {object} options
 * @param {{ devTools: object }} options.chrome
 * @param {{ origin: string }} options.backend
 * @param {{ useScenario: (name: string|null) => object }} options.rig
 * @param {string} options.initScript
 * @param {string} options.screenshotDir
 * @param {string[]} options.only names out of MAIN_ACTION_NAMES
 */
export async function checkMainActions({ screenshotDir, only, ...options }) {
  const failures = [];
  const wanted = (name) => only.includes(name);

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

  for (const [name, check] of Object.entries(FLOW_CHECKS)) {
    if (wanted(name)) failures.push(...(await check({ screenshotDir, ...options })));
  }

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
