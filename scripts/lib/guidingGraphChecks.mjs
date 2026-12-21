// The guide graph has two contexts: docked onto the status bar on every page, and part of the
// layout on the PHD2 guiding page. Plays the changes between them through against a simulated
// PHD2: each keeps its own size, the chart stays the same one with its data and hidden series,
// other panels come back, and the native frame uses the same drawer.
import path from 'node:path';
import { findPageProblems } from './browserChecks.mjs';
import { READ_REACH, STORE, WAIT } from './mainActionChecks.mjs';
import { LANGUAGES, LAYOUT_SIZES, checkGuidingGraphLayout } from './guidingGraphLayoutChecks.mjs';
import { VARIANTS, checkGuidingGraphVariants } from './guidingGraphVariantChecks.mjs';
import {
  BUTTONS,
  CANVAS,
  COUNT_PIXELS,
  GRAPH,
  LEGEND,
  PART,
  SEGMENT,
  SERIES,
  openGuidingPage,
  viewport,
} from './guidingGraphPage.mjs';

const CONTEXT_SIZES = ['320x568', '390x844', '844x390', '768x1024', '1024x768'];

const GRIP = PART('grip');
const SUBNAV = (title) =>
  `[...document.querySelectorAll('.subnav-button')].find((button) => button.title === ${JSON.stringify(title)})`;

const READ_GRAPH = `(() => {
  const graph = ${GRAPH};
  const canvas = graph.querySelector('canvas');
  const rect = (element) => {
    if (!element?.offsetParent && !element?.getClientRects().length) return null;
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return { left, top, right, bottom };
  };
  return {
    stage: graph.dataset.stage,
    graph: rect(graph),
    chart: rect(canvas),
    picture: rect(document.querySelector('[data-testid="phd2-view"]')),
    statusBar: rect(document.querySelector('.tns-status-seg')),
    canvases: graph.querySelectorAll('canvas').length,
    sameCanvas: canvas.dataset.marked === 'yes',
    ids: (${STORE('guiderStore')}.chartInfo?.GuideSteps ?? []).map((step) => step.Id),
    panel: ${STORE('statusBarStore')}.currentPanel,
  };
})()`;

const DEC_PIXELS = COUNT_PIXELS(SERIES.dec);

async function checkContexts(options, size) {
  const { rig, screenshotDir } = options;
  const failures = [];
  const expect = (passed, label, detail = '') => {
    console.log(`${passed ? 'ok  ' : 'FAIL'} ${size} guide graph: ${label}`);
    if (passed) return;
    if (detail) console.log(`     ${detail}`);
    failures.push(`${size} guide graph: ${label} ${detail}`.trim());
  };

  const app = await openGuidingPage(options, { size });
  const { page, settle, click, go } = app;
  const read = () => page.evaluate(READ_GRAPH);
  const dragGrip = async (distance) => {
    const { x, y } = await page.evaluate(`(() => {
      const { left, top, width, height } = ${GRIP}.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    })()`);
    await page.drag({ x, y }, { x, y: Math.min(y - distance, innerBottom - 1) });
    await settle();
  };
  const innerBottom = viewport(size).height;
  const expectStage = async (stage, label) => {
    const state = await read();
    expect(state.stage === stage, label, `is ${state.stage}, should be ${stage}`);
    expect(
      Boolean(state.chart) === ['expanded', 'compact'].includes(stage),
      `${label}: chart matches the stage`
    );
    return state;
  };
  const shot = (name) => page.screenshot(path.join(screenshotDir, size, `${name}.png`));
  const expectCleanPage = async (label) => {
    const state = await page.evaluate(`({
      text: document.body.innerText,
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
    })`);
    const problems = findPageProblems({ ...state, exceptions: page.exceptions });
    page.exceptions.length = 0;
    expect(problems.length === 0, `${label}: page without problems`, problems.join(', '));
  };
  const start = async (route) => {
    await app.start(route);
    await page.waitFor(`!!${SEGMENT('Guiding')}`, 'the guider on the status bar');
  };
  // Docked: over the whole width of the page, right on top of the status bar
  const expectDocked = (state, label) =>
    expect(
      Math.abs(state.graph.bottom - state.statusBar.top) < 4 && state.graph.top > 0,
      `${label}: docked onto the status bar`,
      JSON.stringify(state)
    );
  const expectInPage = async (state, label) => {
    const { graph, picture } = state;
    expect(
      picture.bottom <= graph.top + 1,
      `${label}: below the picture`,
      JSON.stringify({ graph, picture })
    );
    const buttons = await page.evaluate(READ_REACH(BUTTONS));
    expect(
      buttons.length > 0 && buttons.every(({ reach }) => reach === 5),
      `${label}: every PHD2 button can be reached`,
      JSON.stringify(buttons)
    );
  };

  await start('/equipment');

  // The three stages on the status bar
  await expectStage('collapsed', 'starts closed');
  await click(SEGMENT('Guiding'));
  expectDocked(await expectStage('minimal', 'the status bar opens with RMS only'), 'minimal');
  await click(GRIP);
  expectDocked(await expectStage('compact', 'the grip opens the chart'), 'compact');
  await page.waitFor(`${STORE('guiderStore')}.chartInfo?.GuideSteps?.length`, 'the guide steps');
  await page.evaluate(`${CANVAS}.dataset.marked = 'yes'`);
  await shot('global-compact');
  await dragGrip(50);
  expectDocked(await expectStage('expanded', 'dragging up enlarges it'), 'expanded');
  await shot('global-expanded');
  await dragGrip(-50);
  await expectStage('compact', 'dragging down shrinks it');
  await dragGrip(-50);
  await expectStage('minimal', 'dragging down leaves the RMS strip');
  await dragGrip(-50);
  await expectStage('collapsed', 'dragging down again closes it');
  await click(SEGMENT('Guiding'));
  await click(GRIP);
  await click(GRIP);
  await expectStage('expanded', 'a tap on the grip enlarges it');

  // Pages other than the guiding page share it
  await go('/settings');
  expectDocked(await expectStage('expanded', 'stays open on another page'), 'another page');
  const covered = await page.evaluate(`(async () => {
    scrollTo(0, document.documentElement.scrollHeight);
    await ${WAIT(200)};
    const content = document.querySelector('.container.mx-auto').getBoundingClientRect();
    scrollTo(0, 0);
    return content.bottom - ${GRAPH}.getBoundingClientRect().top;
  })()`);
  expect(
    covered <= 1,
    'the end of the page scrolls out from under it',
    `${covered}px stay covered`
  );
  await expectCleanPage('another page');

  // A series is hidden on the status bar and has to stay hidden everywhere
  await click(LEGEND('decDuration')); // drawn in the same color
  expect((await page.evaluate(DEC_PIXELS)) > 0, 'draws the Dec series');
  await click(LEGEND('dec'));
  expect((await page.evaluate(DEC_PIXELS)) === 0, 'a tap on the legend hides it');

  // Global -> guiding page -> global, with a size of its own on each side
  const idsBefore = (await read()).ids;
  await go('/guider');
  await expectStage('minimal', 'the guiding image starts with RMS only');
  await click(GRIP);
  let state = await expectStage('compact', 'the guiding page has its own size');
  await expectInPage(state, 'compact');
  await expectCleanPage('guiding page');
  await shot('page-compact');
  expect(state.canvases === 1 && state.sameCanvas, 'the guiding page shows the same chart');
  expect(
    state.ids.length === rig.historySize &&
      state.ids.at(-1) >= idsBefore.at(-1) &&
      state.ids.every((id, index) => index === 0 || id === state.ids[index - 1] + 1),
    'the guide steps go on without a gap'
  );
  expect((await page.evaluate(DEC_PIXELS)) === 0, 'the hidden series stays hidden');

  await click(GRIP);
  await expectInPage(await expectStage('expanded', 'enlarged on the guiding page'), 'expanded');
  await shot('page-expanded');
  await dragGrip(-50);
  await dragGrip(-50);
  state = await expectStage('minimal', 'folded on the guiding page');
  await expectInPage(state, 'folded');
  await shot('page-collapsed');
  await go('/equipment');
  state = await expectStage('expanded', 'the other pages keep their size');
  expectDocked(state, 'back on another page');
  expect(state.canvases === 1 && state.sameCanvas, 'still the same chart');
  expect((await page.evaluate(DEC_PIXELS)) === 0, 'the series is still hidden');

  // The other way round: a change on the status bar does not reach the guiding page
  await click(GRIP);
  await expectStage('compact', 'compact again on the status bar');
  await go('/guider');
  await expectStage('minimal', 'the guiding page stays folded');
  await click(GRIP);
  await expectStage('compact', 'the grip opens it on the guiding page');
  await click(SEGMENT('Guiding'));
  await expectStage('minimal', 'the status bar folds it on the guiding page');
  await click(SEGMENT('Guiding'));
  await click(GRIP);
  await expectStage('expanded', 'the guiding page is enlarged');
  await go('/equipment');
  await expectStage('compact', 'the status bar is still compact');

  // Closed on the status bar stays closed after the guiding page
  await click(SEGMENT('Guiding'));
  await go('/guider');
  await expectStage('expanded', 'the guiding page opens on its own');
  await go('/equipment');
  await expectStage('collapsed', 'closed before, closed after the guiding page');

  // Other panels
  await click(SEGMENT('Camera'));
  await go('/guider');
  state = await expectStage('expanded', 'the graph takes the place of the camera panel');
  expect(state.panel === null, 'the camera panel is closed on the guiding page');
  await click(SEGMENT('Camera'));
  state = await expectStage('collapsed', 'the camera panel takes the place of the graph');
  expect(state.panel === 'camera', 'the camera panel opens on the guiding page');
  await click(SEGMENT('Camera'));
  await expectStage('expanded', 'the graph returns when the panel closes');
  await go('/equipment');
  expect((await read()).panel === 'camera', 'the camera panel from before is open again');
  await click(SEGMENT('Camera'));

  // The settings tab and the sky atlas over the guiding page
  await go('/guider');
  await click(
    `document.querySelector('[data-testid=phd2-open-settings]') || ${SUBNAV('Settings')}`
  );
  await expectStage('collapsed', 'the settings tab has the room for itself');
  await click(SUBNAV('Guider'));
  await expectStage('expanded', 'back on the guiding tab');
  await page.evaluate(`${STORE('store')}.showSkyAtlas = true`);
  await settle();
  await expectStage('collapsed', 'the sky atlas shows the status bar as on any page');
  await page.evaluate(`${STORE('store')}.showSkyAtlas = false`);
  await settle();
  await expectStage('expanded', 'the guiding page returns from under the sky atlas');

  // Turning the device on the guiding page
  const { width, height } = viewport(size);
  await page.setViewport({ width: height, height: width });
  await settle();
  state = await expectStage('expanded', 'keeps its size when the device is turned');
  expect(state.sameCanvas, 'keeps the chart when the device is turned');
  await expectInPage(state, 'turned');
  await page.setViewport({ width, height });
  await settle();

  // One poll a second, on the guiding page as on the status bar, and none while it is folded
  const requestsIn = async (ms) => {
    const start = rig.state.graphRequests;
    await page.evaluate(WAIT(ms));
    return rig.state.graphRequests - start;
  };
  const open = await requestsIn(4000);
  expect(open >= 2 && open <= 5, 'one graph request a second', `${open} in 4 s`);
  await click(SEGMENT('Guiding'));
  const folded = await requestsIn(2500);
  expect(folded === 0, 'no graph request while it is folded', `${folded} in 2.5 s`);

  // Both sizes survive a restart: the guiding page was folded, the status bar is enlarged
  await go('/equipment');
  await click(SEGMENT('Guiding'));
  await click(GRIP);
  await expectStage('expanded', 'enlarged before the restart');
  await start('/guider');
  await page.waitFor(`${STORE('statusBarStore')}.guidingPage.tab`, 'the PHD2 page');
  await settle();
  await expectStage('minimal', 'the guiding page is folded after a restart');
  await go('/equipment');
  await click(SEGMENT('Guiding'));
  await expectStage('expanded', 'the status bar opens enlarged after a restart');

  rig.state.guider = 'native';
  await page.waitFor(
    `${STORE('store')}.guiderInfo.DeviceId === 'InternalGuider'`,
    'the native guider'
  );
  await go('/guider');
  await page.waitFor(`${STORE('statusBarStore')}.guidingPage.tab`, 'the native page');
  await settle();
  if (width < 1024) {
    state = await expectStage('minimal', 'native frame starts with the RMS strip');
    expectDocked(state, 'native frame');
    expect(await page.evaluate(`${GRIP}.innerText.includes('0.84')`), 'native RMS is visible');
    await click(GRIP);
    expectDocked(await expectStage('compact', 'native frame expands the graph'), 'native frame');
    if (width > height) {
      const frame = await page.evaluate(
        `document.querySelector('[data-testid="native-frame-viewport"]').getBoundingClientRect().toJSON()`
      );
      const drawer = (await read()).graph;
      expect(
        frame.height > 0 && frame.bottom <= drawer.top,
        'native frame fits above the drawer',
        JSON.stringify({ frame, drawer })
      );
    }
    await shot('native');
    await click(SUBNAV('Graph'));
    await expectStage('collapsed', 'no duplicate graph in the native graph tab');
  } else {
    await expectStage('collapsed', 'no duplicate graph on the native dashboard');
  }
  await go('/equipment');
  await expectStage('expanded', 'native page restores the global size');
  await page.close();
  return failures;
}

// Requests that would make a real rig do something. The simulated PHD2 answers none of them, so
// they end up with the unhandled ones; opening, resizing and turning must not send any.
const COMMANDS =
  /^(?!GET )|\/(start|stop|slew|park|unpark|home|sync|move|capture|abort|connect|disconnect|cool|warm|loop|dither|auto-select|flip|change-value|set[-/])/i;

const READS = /^GET .*\/(slew-rates|dither-(mode|ra-only|scale)|capture\/statistics(\/full)?)$/;
// The app keeps its own settings in the plugin, and the equipment page lets the plugin look for a
// running PHD2 before it lists the profiles. Neither has to do with the graph.
const EXPECTED = ['POST /api/settings', 'POST /api/phd2/connect'];

/** `only`: names of sizes, languages or variants, all of them by default */
export async function checkGuidingGraph({ only, ...options }) {
  const names = [...LAYOUT_SIZES, ...LANGUAGES, ...VARIANTS];
  const unknown = (only ?? []).filter((name) => !names.includes(name));
  if (unknown.length) {
    throw new Error(`Unknown: ${unknown.join(', ')}. Choose from ${names.join(', ')}.`);
  }
  const failures = [];
  for (const size of CONTEXT_SIZES.filter((name) => !only || only.includes(name))) {
    failures.push(...(await checkContexts(options, size)));
  }
  failures.push(...(await checkGuidingGraphLayout({ only, ...options })));
  failures.push(...(await checkGuidingGraphVariants({ only, ...options })));

  const commands = [...options.backend.unhandled].filter(
    (request) => COMMANDS.test(request) && !READS.test(request) && !EXPECTED.includes(request)
  );
  console.log(`${commands.length ? 'FAIL' : 'ok  '} guide graph: no command reaches the backend`);
  if (commands.length) console.log(`     ${commands.join(', ')}`);
  if (commands.length) failures.push(`guide graph: commands were sent: ${commands.join(', ')}`);
  return failures;
}
