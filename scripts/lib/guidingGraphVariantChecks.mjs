// The guide graph in the situations that are not a matter of screen size: under NINA, in simple
// mode, with another guider than PHD2, on a phone with a notch, and when something changes or fails
// while the graph is open.
import { STORE } from './mainActionChecks.mjs';
import { GRAPH_SCALE } from './guidingFixtures.mjs';
import {
  BUTTONS,
  COUNT_PIXELS,
  GRAPH,
  LEGEND,
  PART,
  PICTURE,
  SEGMENT,
  SERIES,
  openGuidingPage,
  viewport,
} from './guidingGraphPage.mjs';
import {
  ATLAS,
  DIALOG_BUTTON,
  LOCK,
  READ_PICTURE,
  SHOW_ATLAS,
  createTools,
  expectPicture,
  overlap,
} from './guidingGraphLayoutChecks.mjs';

const BAR = STORE('statusBarStore');
const RMS = `document.querySelector('#guide-graph-rms')`;
const VISIBLE_PART = (name) => `Boolean(${PART(name)}?.offsetParent)`;

const RECTS = (elements) => `${elements}.map((element) => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom };
})`;

async function openPicture({ start, page, settle, setStage }) {
  await start('/guider');
  await page.waitFor(`${PICTURE}?.naturalWidth && ${LOCK}`, 'the guide camera picture');
  await setStage('compact');
  await page.waitFor(`${STORE('guiderStore')}.chartInfo?.GuideSteps?.length`, 'the guide steps');
  await settle(3500); // the star positions are asked for every 3 s
}

// PHD2 on NINA has no route to clear the graph and no parameters of the algorithms
async function checkNina(tools) {
  const { page, rig, expect, expectReachable, click, setStage, shot } = tools;
  Object.assign(rig.state, { pins: false, scale: GRAPH_SCALE.PIXELS });
  await openPicture(tools);
  for (const stage of ['compact', 'expanded']) {
    await setStage(stage);
    expect(
      !(await page.evaluate(`${VISIBLE_PART('settings')} || ${VISIBLE_PART('clear')}`)),
      `${stage}: no settings and no clearing`
    );
    await expectReachable(`[${PART('grip')}, ${PART('hide')}]`, `${stage}: the graph's buttons`, {
      count: 2,
      smallest: 48,
    });
    await expectPicture(tools, stage);
    await shot(stage);
  }
  const rms = await page.evaluate(`${RMS}.innerText`);
  expect(rms.includes('0.42px') && !rms.includes('"'), 'the RMS is in pixels', rms);
  await click(LEGEND('decDuration'));
  const drawn = await page.evaluate(COUNT_PIXELS(SERIES.dec));
  await click(LEGEND('dec'));
  const hidden = await page.evaluate(COUNT_PIXELS(SERIES.dec));
  expect(drawn > 0 && hidden === 0, 'the legend hides a series', { drawn, hidden });
}

// The rating above the chart must not take the graph's buttons their room
async function checkSimpleMode(tools) {
  const { page, expect, expectReachable, setStage, shot } = tools;
  await tools.start('/guider');
  await page.evaluate(`${STORE('settings')}.setSimpleModeEnabled(true)`);
  await openPicture(tools);
  const rating = `[...${GRAPH}.querySelectorAll('button[aria-expanded]')]`;
  for (const stage of ['compact', 'expanded']) {
    await setStage(stage);
    await expectReachable(rating, `${stage}: the rating can be opened`);
    await expectReachable(BUTTONS, `${stage}: every guiding button can be reached`, {
      count: 3,
      smallest: 38,
    });
    const legend = await page.evaluate(`[...${GRAPH}.querySelectorAll('[data-series]')].map((b) => {
      const { left, top, width } = b.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + 24)?.closest('button') === b;
    })`);
    expect(legend.length === 5 && legend.every(Boolean), `${stage}: the legend is free`, legend);
    await expectPicture(tools, stage);
    await shot(stage);
  }
}

// Guiders without a layout of their own open the graph on the status bar, as they always did
async function checkOtherGuider(tools) {
  const { page, rig, expect, click, go, settle, shot } = tools;
  rig.state.guider = 'other';
  await tools.start('/equipment');
  const read = () => page.evaluate(`({ panel: ${BAR}.currentPanel, stage: ${BAR}.graphStage })`);
  await click(SEGMENT('Mount'));
  await go('/guider');
  await settle(600);
  let state = await read();
  expect(
    state.panel === 'guider' && state.stage === 'minimal',
    'its page opens with RMS only',
    state
  );
  await shot('page');
  await go('/equipment');
  state = await read();
  expect(state.panel === 'mount', 'leaving the page brings the mount panel back', state);
  await go('/guider');
  await click(SEGMENT('Guiding'));
  await go('/equipment');
  state = await read();
  expect(state.panel === null, 'closed on the page, it stays closed', state);
}

// The buttons of the captured image stand between the quick access, the capture bar and the graph
async function checkCameraImage(tools) {
  const { page, expect, expectReachable, go, setStage, shot } = tools;
  await tools.start('/equipment');
  await go('/camera');
  await page.evaluate(`${STORE('imageStore')}.getImage()`);
  await page.waitFor(
    `document.querySelector('img[alt="Captured Astrophoto"]')?.naturalWidth`,
    'the captured image'
  );
  const controls = `[...(document.querySelector('[title="Download Image"]')?.parentElement
    .querySelectorAll('button') ?? [])]`;
  for (const stage of ['collapsed', 'minimal', 'compact', 'expanded']) {
    await setStage(stage);
    // In a short viewport the buttons may have to be scrolled to
    const reached = await page.evaluate(`(async () => {
      const result = [];
      for (const button of ${controls}) {
        button.scrollIntoView({ block: 'nearest' });
        await new Promise((resolve) => setTimeout(resolve, 50));
        const { left, top, width, height } = button.getBoundingClientRect();
        const hit = document.elementFromPoint(left + width / 2, top + height / 2);
        result.push({ title: button.title, free: button.contains(hit) });
      }
      ${controls}[0]?.scrollIntoView({ block: 'nearest' });
      return result;
    })()`);
    expect(
      reached.length >= 3 && reached.every(({ free }) => free),
      `${stage}: every button of the image can be reached`,
      reached
    );
    await expectReachable(
      `[...document.querySelector('#exposure').closest('.fixed').querySelectorAll('button')]
        .filter((button) => button.offsetWidth > 40)`,
      `${stage}: capture, loop and settings can be reached`,
      { count: 3 }
    );
    await shot(stage);
  }
}

// PHD2 sends a new picture every few seconds, also while the one on screen is zoomed
async function checkNewPicture(tools) {
  const { page, rig, expect, click, settle } = tools;
  await openPicture(tools);
  const { picture, width } = await page.evaluate(READ_PICTURE);
  const x = (picture.left + picture.right) / 2;
  const y = (picture.top + picture.bottom) / 2;
  await page.evaluate(`${PICTURE}.dispatchEvent(new WheelEvent('wheel',
    { bubbles: true, cancelable: true, deltaY: -300, clientX: ${x}, clientY: ${y} }))`);
  await settle();
  const source = await page.evaluate(`${PICTURE}.src`);
  rig.state.exposure = 3;
  await page.waitFor(
    `${PICTURE}.src !== ${JSON.stringify(source)} && ${PICTURE}.complete`,
    'the next picture'
  );
  await settle(600);
  const next = await page.evaluate(READ_PICTURE);
  expect(next.width > width * 1.2, 'the next picture keeps the zoom', { width, next: next.width });
  await click(`document.querySelector('[data-testid="phd2-view"] button.absolute.left-4')`);
  await expectPicture(tools, 'zoom reset after the next picture');
}

async function checkFailedClear(tools) {
  const { page, rig, expect, click, shot } = tools;
  await openPicture(tools);
  rig.state.refuseClear = true;
  const steps = `${STORE('guiderStore')}.chartInfo.GuideSteps.length`;
  await click(PART('clear'));
  await click(DIALOG_BUTTON('Clear graph'));
  const message = await page.evaluate(
    `document.querySelector('#app').__vue_app__.config.globalProperties
      .$t('components.guider.clearGraphError')`
  );
  await page.waitFor(
    `document.body.innerText.includes(${JSON.stringify(message)})`,
    'the message about the failed clearing'
  );
  expect((await page.evaluate(steps)) === rig.historySize, 'a refused clearing keeps the graph');
  await shot('message');
}

// An iPhone held sideways: the notch may be at either side, both insets are reported
async function checkNotch(tools, size) {
  const { page, expect, expectReachable, settle, setStage, shot } = tools;
  const inset = 47;
  await page.setSafeArea({ left: inset, right: inset, bottom: 21 });
  await openPicture(tools);
  const { width } = viewport(size);
  for (const stage of ['compact', 'expanded']) {
    await setStage(stage);
    await expectPicture(tools, `guiding page, ${stage}`);
    await expectReachable(BUTTONS, `guiding page, ${stage}: every guiding button`, { count: 3 });
    const [graph] = await page.evaluate(RECTS(`[${GRAPH}]`));
    expect(graph.right <= width - inset + 1, `guiding page, ${stage}: clear of the notch`, graph);
    await shot(`page-${stage}`);
  }
  await page.evaluate(SHOW_ATLAS(true));
  await page.waitFor(`${ATLAS('.celestia-atlas-toolbar')}.length`, 'the sky atlas', 60000);
  for (const stage of ['compact', 'expanded']) {
    await setStage(stage);
    await settle(500);
    await expectReachable(
      ATLAS('.celestia-atlas-toolbar button'),
      `atlas, ${stage}: the toolbar can be reached`,
      { count: 5, smallest: 38 }
    );
    const [toolbar] = await page.evaluate(RECTS(ATLAS('.celestia-atlas-toolbar')));
    const [search] = await page.evaluate(RECTS(ATLAS('.celestia-atlas-header')));
    const [graph] = await page.evaluate(RECTS(`[${GRAPH}]`));
    const [navigation] = await page.evaluate(
      RECTS(`[...document.querySelectorAll('nav')].filter((nav) => nav.offsetParent ||
        nav.getClientRects().length).slice(0, 1)`)
    );
    const parts = { toolbar, search, graph, navigation };
    expect(
      !overlap(toolbar, graph) && !overlap(search, graph) && graph.right <= width - inset + 1,
      `atlas, ${stage}: nothing lies under the graph or the notch`,
      parts
    );
    // The inset is part of the graph's width already; counted twice it would leave a gap
    expect(
      Math.abs(graph.right - Math.max(toolbar.right, search.right)) < inset,
      `atlas, ${stage}: the notch is counted once`,
      parts
    );
    await shot(`atlas-${stage}`);
  }
}

// The default PINS guider has its own camera and controls.
async function checkNativeFrame({ page, rig, expect, start, setStage, shot, settle, click }) {
  rig.state.guider = 'native';
  await start('/guider');
  const image = `document.querySelector('[data-testid="native-guider-frame"] img')`;
  await page.waitFor(image + '?.naturalWidth === 800', 'native camera image');
  for (const size of ['568x320', '844x390', '390x844']) {
    await page.setViewport(viewport(size));
    await settle();
    for (const stage of ['minimal', 'compact', 'expanded']) {
      await setStage(stage);
      const state = await page.evaluate(`(() => {
        const image = ${image};

        const rect = image.getBoundingClientRect();
        const graph = ${GRAPH}.getBoundingClientRect();
        return {height:rect.height,top:rect.top,bottom:rect.bottom,graph:graph.top,overflow:document.documentElement.scrollWidth > innerWidth};
      })()`);
      expect(
        state.height >= 80 && state.top >= 48 && state.bottom <= state.graph + 1 && !state.overflow,
        size + ' ' + stage + ' native image fits',
        state
      );
      if (stage !== 'minimal') {
        const [plot, drawer] = await page.evaluate(
          RECTS(`[${GRAPH}.querySelector('canvas'), ${GRAPH}]`)
        );
        expect(
          plot.bottom <= drawer.bottom + 1 && plot.bottom - plot.top >= 24,
          size + ' ' + stage + ' native plot fits',
          { plot, drawer }
        );
      }
      await shot(size + '-' + stage);
    }
  }
  await click(PART('hide'));
  expect(
    await page.evaluate(BAR + ".graphStage === 'minimal'"),
    'folding leaves native RMS visible'
  );
}

const CHECKS = {
  'native-frame': { size: '568x320', check: checkNativeFrame },
  nina: { size: '390x844', check: checkNina },
  simple: { size: '320x568', check: checkSimpleMode },
  'simple-sideways': { size: '844x390', check: checkSimpleMode },
  'other-guider': { size: '390x844', check: checkOtherGuider },
  'camera-image': { size: '568x320', check: checkCameraImage },
  'camera-image-tablet': { size: '1024x768', check: checkCameraImage },
  'new-picture': { size: '390x844', check: checkNewPicture },
  'failed-clear': { size: '390x844', check: checkFailedClear },
  notch: { size: '844x390', check: checkNotch },
};
export const VARIANTS = Object.keys(CHECKS);

/** `only`: names of variants, all of them by default */
export async function checkGuidingGraphVariants({ only, ...options }) {
  const failures = [];
  const { state } = options.rig;
  for (const name of VARIANTS.filter((variant) => !only || only.includes(variant))) {
    const { size, check } = CHECKS[name];
    const before = { ...state };
    const app = await openGuidingPage(options, { size });
    const tools = createTools(options, app, size, failures, `guide graph, ${name}`);
    const shot = (picture) => tools.shot(`../variants/${name}-${picture}`);
    await check({ ...tools, shot }, size);
    const { exceptions } = app.page;
    tools.expect(exceptions.length === 0, 'no exceptions', exceptions);
    await app.page.close();
    const { pins, scale, exposure, refuseClear } = before;
    Object.assign(state, { pins, scale, exposure, refuseClear });
  }
  return failures;
}
