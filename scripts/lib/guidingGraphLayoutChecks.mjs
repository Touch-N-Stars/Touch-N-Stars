// The guide graph at every screen size: the guide camera picture stays whole and uncovered, all
// controls can be reached, and the pages the graph is docked on stay usable, the sky atlas above
// all. The picture is checked as it is painted - its size on the screen and the bright frame at
// its edges - because a box that is there says nothing about what it shows.
import fs from 'node:fs';
import path from 'node:path';
import { READ_OVERFLOW, WIDE_FONT } from './atlasFramingChecks.mjs';
import { findPageProblems } from './browserChecks.mjs';
import { READ_REACH, STORE } from './mainActionChecks.mjs';
import {
  BUTTONS,
  CANVAS,
  COUNT_PIXELS,
  GRAPH,
  LEGEND,
  PART,
  PICTURE,
  SERIES,
  openGuidingPage,
  viewport,
} from './guidingGraphPage.mjs';

export const LAYOUT_SIZES = [
  '320x568',
  '360x640',
  '360x740',
  '390x844',
  '430x932',
  '568x320',
  '640x360',
  '740x360',
  '844x390',
  '768x1024',
  '1024x768',
  '1920x1080',
];
const STAGES = ['minimal', 'compact', 'expanded'];
// Guide cameras are 4:3 mostly; these are wide, square and upright
const OTHER_PICTURES = [
  { width: 1936, height: 1096 },
  { width: 640, height: 640 },
  { width: 480, height: 640 },
];
const OTHER_PICTURE_SIZES = ['320x568', '568x320', '768x1024'];
const PAGES = ['/camera', '/mount', '/autofocus', '/sequence', '/seq-mon', '/framing'];
export const LANGUAGES = fs
  .readdirSync(path.resolve('src/locales'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => path.basename(file, '.json'));
const LANGUAGE_SIZES = ['320x568', '568x320', '844x390'];

// The longer side of the smallest picture that still shows a star, in px
const SMALLEST_PICTURE = 160;
const STAR_TOLERANCE = 0.6;
// The seven buttons of a guider that loops stand in one row at 320 px
const SMALLEST_BUTTON = 38;

const VIEW = `document.querySelector('[data-testid="phd2-view"]')`;
export const LOCK = `${VIEW}.querySelector('.border-2.border-status-ok:not(.rounded-full)')`;
const STARS = `${VIEW}.querySelectorAll('.rounded-full.border-2.border-status-ok')`;
const DIALOG = `document.querySelector('[role="dialog"]')`;

// Where the picture is painted: object-contain leaves bars inside the element, zooming scales it
export const READ_PICTURE = `(() => {
  const rect = (element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return { left, top, right, bottom };
  };
  const center = (element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };
  const image = ${PICTURE};
  const box = image.getBoundingClientRect();
  const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const left = box.left + (box.width - width) / 2;
  const top = box.top + (box.height - height) / 2;
  return {
    scale,
    width,
    height,
    picture: { left, top, right: left + width, bottom: top + height },
    view: rect(${VIEW}),
    graph: rect(${GRAPH}.parentElement),
    buttons: ${BUTTONS}.map(rect),
    lock: ${LOCK} && center(${LOCK}),
    stars: [...${STARS}].map(center),
  };
})()`;

export const overlap = (a, b) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
const inside = (inner, outer) =>
  inner.left >= outer.left - 0.5 &&
  inner.top >= outer.top - 0.5 &&
  inner.right <= outer.right + 0.5 &&
  inner.bottom <= outer.bottom + 0.5;
const sizeOf = ({ left, top, right, bottom }) =>
  `${Math.round(right - left)}x${Math.round(bottom - top)}`;

// Points across the edges of the picture, two pixels to either side. At the bottom left stands
// the state of PHD2.
function edgePoints({ left, top, right, bottom }) {
  const across = (from, to, share) => from + (to - from) * share;
  const spots = [
    ...[0.1, 0.35, 0.9].map((at) => ['top', across(left, right, at), top, 'y']),
    ...[0.1, 0.6, 0.9].map((at) => ['right', right - 1, across(top, bottom, at), 'x']),
    ...[0.75, 0.9].map((at) => ['bottom', across(left, right, at), bottom - 1, 'y']),
    ...[0.1, 0.6].map((at) => ['left', left, across(top, bottom, at), 'x']),
  ];
  return spots.flatMap(([edge, x, y, axis], spot) =>
    [-2, -1, 0, 1, 2].map((offset) => ({
      name: `${edge}-${spot}`,
      x: axis === 'x' ? x + offset : x,
      y: axis === 'y' ? y + offset : y,
    }))
  );
}

export const SHOW_ATLAS = (visible) => `${STORE('store')}.showSkyAtlas = ${visible}`;
// Visible elements of the atlas
export const ATLAS = (selector) =>
  `[...document.querySelectorAll(${JSON.stringify(
    selector
      .split(', ')
      .map((part) => `.celestia-atlas-container ${part}`)
      .join(', ')
  )})].filter((element) => element.offsetParent)`;
export const DIALOG_BUTTON = (label) =>
  `[...document.querySelectorAll('button')].find((button) => button.offsetParent &&
    button.innerText.trim() === ${JSON.stringify(label)} && !${GRAPH}.contains(button))`;

function createReport(failures, prefix) {
  return (passed, label, detail) => {
    console.log(`${passed ? 'ok  ' : 'FAIL'} ${prefix}: ${label}`);
    if (passed) return;
    const text = detail === undefined ? '' : JSON.stringify(detail);
    if (text) console.log(`     ${text}`);
    failures.push(`${prefix}: ${label} ${text}`.trim());
  };
}

// What the parts of the check below work with
export function createTools(options, app, size, failures, name = 'guide graph layout') {
  const { page, settle } = app;
  const expect = createReport(failures, `${size} ${name}`);
  return {
    ...app,
    size,
    rig: options.rig,
    expect,
    shot: (name) => page.screenshot(path.join(options.screenshotDir, size, `${name}.png`)),
    async setStage(stage) {
      await page.evaluate(`${STORE('statusBarStore')}.setGraphStage('${stage}')`);
      await settle(500);
    },
    async expectReachable(elements, label, { count = 1, smallest = 44 } = {}) {
      const found = await page.evaluate(READ_REACH(elements));
      const bad = found.filter(
        ({ reach, width, height }) => reach < 5 || width < smallest || height < smallest
      );
      const enough = found.length >= count;
      expect(enough && bad.length === 0, label, enough ? bad : found);
    },
  };
}

export async function expectPicture({ page, rig, expect }, label) {
  const state = await page.evaluate(READ_PICTURE);
  const { picture, graph, buttons, scale } = state;
  expect(
    Math.min(state.width, state.height) > 0 &&
      Math.max(state.width, state.height) >= SMALLEST_PICTURE,
    `${label}: the picture is large enough (${sizeOf(picture)})`
  );
  expect(inside(picture, state.view), `${label}: the picture is whole`, state);
  expect(
    !overlap(picture, graph) && !buttons.some((button) => overlap(picture, button)),
    `${label}: neither graph nor buttons cover the picture`,
    { picture, graph, buttons }
  );
  const points = edgePoints(picture);
  const pixels = await page.readPixels(points);
  const brightest = {};
  points.forEach(({ name }, index) => {
    brightest[name] = Math.max(brightest[name] ?? 0, Math.min(...pixels[index]));
  });
  expect(
    Object.values(brightest).every((value) => value > 60),
    `${label}: all four edges of the picture are painted`,
    brightest
  );
  const place = ({ X, Y }) => ({ x: picture.left + X * scale, y: picture.top + Y * scale });
  const pairs = [
    [state.lock, place(rig.lockPosition())],
    ...rig.secondaryStars().map((star, index) => [state.stars[index], place(star)]),
  ];
  const deviation = Math.max(
    ...pairs.map(([marker, star]) =>
      marker ? Math.max(Math.abs(marker.x - star.x), Math.abs(marker.y - star.y)) : Infinity
    )
  );
  expect(
    deviation <= STAR_TOLERANCE,
    `${label}: lock position and stars are marked where they are`,
    { deviation, pairs }
  );
  return state;
}

async function expectGraphControls({ page, expect, expectReachable }, label) {
  await expectReachable(
    `[${['grip', 'settings', 'clear', 'hide'].map(PART).join(', ')}]`,
    `${label}: every button of the graph's header can be reached`,
    { count: 4, smallest: 48 }
  );
  // A legend button is lower than its touch area, which goes on over the chart
  const legend = await page.evaluate(`[...${GRAPH}.querySelectorAll('[data-series]')].map((b) => {
    const { left, top, right, width } = b.getBoundingClientRect();
    const hits = (y) =>
      document.elementFromPoint(left + width / 2, top + y)?.closest('button') === b;
    return {
      width,
      whole: left >= 0 && right <= innerWidth && b.scrollWidth <= b.clientWidth + 1,
      touch: hits(2) && hits(24) && hits(46),
    };
  })`);
  expect(
    legend.length === 5 && legend.every(({ width, whole, touch }) => whole && touch && width >= 38),
    `${label}: the legend is whole and easy to hit`,
    legend
  );
}

async function checkPageStages(tools, measured) {
  const { page, rig, size, expect, expectReachable, setStage, shot } = tools;
  for (const stage of STAGES) {
    await setStage(stage);
    const { picture, graph } = await expectPicture(tools, stage);
    measured.push({ size, stage, picture: sizeOf(picture), graph: sizeOf(graph) });
    await expectReachable(BUTTONS, `${stage}: every guiding button can be reached`, {
      count: 3,
      smallest: SMALLEST_BUTTON,
    });
    if (stage !== 'minimal') await expectGraphControls(tools, stage);
    await shot(`page-${stage}`);
  }
  const stats = await page.evaluate(`(async () => {
    const stats = ${PART('stats')};
    stats.scrollIntoView({ block: 'end' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const { bottom, height } = stats.getBoundingClientRect();
    const limit = ${GRAPH}.getBoundingClientRect().bottom;
    stats.parentElement.scrollTop = 0;
    return { bottom, height, limit };
  })()`);
  expect(
    stats.height > 40 && stats.bottom <= stats.limit + 1,
    'expanded: the statistics can be scrolled into view',
    stats
  );

  // A guider that loops has all its buttons
  rig.state.appState = 'Looping';
  await page.waitFor(`${BUTTONS}.length > 4`, 'the buttons of a guider that loops');
  for (const stage of STAGES) {
    await setStage(stage);
    const { picture, width, height } = await page.evaluate(READ_PICTURE);
    expect(
      Math.min(width, height) >= 90,
      `looping, ${stage}: a useful picture stays (${sizeOf(picture)})`
    );
    await expectReachable(BUTTONS, `looping, ${stage}: every guiding button can be reached`, {
      count: 5,
      smallest: SMALLEST_BUTTON,
    });
  }
  await shot('page-looping');
  rig.state.appState = 'Guiding';
  await page.waitFor(`${BUTTONS}.length <= 4 && ${LOCK}`, 'the guider to guide again');
  await setStage('compact');
}

async function checkGraphControls({ page, rig, expect, click, settle, setStage, shot }) {
  // Lines and bars share their colors, so each series is looked at without the others
  const ids = Object.keys(SERIES);
  for (const id of ids) await click(LEGEND(id));
  await shot('page-no-series');
  for (const id of ids) {
    const pressed = () => page.evaluate(`${LEGEND(id)}.getAttribute('aria-pressed')`);
    const read = async () => [await page.evaluate(COUNT_PIXELS(SERIES[id])), await pressed()];
    const before = await read();
    await click(LEGEND(id));
    const on = await read();
    await click(LEGEND(id));
    const off = await read();
    expect(
      before[0] === 0 &&
        before[1] === 'false' &&
        on[0] > 10 &&
        on[1] === 'true' &&
        off[0] === 0 &&
        off[1] === 'false',
      `the ${id} series can be switched on and off`,
      { before, on, off }
    );
  }
  for (const id of ids) await click(LEGEND(id));
  await page.evaluate(`${LEGEND('dec')}.focus()`);
  await page.pressEnter();
  await settle();
  expect(
    await page.evaluate(`${LEGEND('dec')}.getAttribute('aria-pressed') === 'false'`),
    'the keyboard switches a series as well'
  );
  await click(LEGEND('dec'));

  const { clears } = rig.state;
  await click(PART('clear'));
  await shot('clear-question');
  await click(DIALOG_BUTTON('Cancel'));
  expect(rig.state.clears === clears, 'cancelled, the graph keeps its data');
  await click(PART('clear'));
  await click(DIALOG_BUTTON('Clear graph'));
  expect(rig.state.clears === clears + 1, 'confirmed, the graph is cleared once');

  await click(PART('settings'));
  const opened = await page.evaluate(`!!${DIALOG}`);
  await shot('settings');
  await page.pressEscape();
  await settle();
  expect(opened && (await page.evaluate(`!${DIALOG}`)), 'the settings open and close');

  // Another size is only another layout, no reason to ask PHD2 again. Every 5 s it is asked for
  // its six parameters anyway, so one round may fall into the changes.
  const { paramRequests } = rig.state;
  for (const stage of ['expanded', 'compact', 'expanded', 'compact', 'expanded', 'compact']) {
    await setStage(stage);
  }
  const asked = rig.state.paramRequests - paramRequests;
  expect(asked <= 6, 'changing the size asks PHD2 for nothing', asked);
}

async function checkZoomAndTurn(tools) {
  const { page, size, expect, expectReachable, click, settle } = tools;
  const before = await page.evaluate(READ_PICTURE);
  const x = (before.picture.left + before.picture.right) / 2 + 10;
  const y = (before.picture.top + before.picture.bottom) / 2 + 10;
  await page.evaluate(`(() => {
    for (let turn = 0; turn < 3; turn++) {
      ${PICTURE}.dispatchEvent(new WheelEvent('wheel',
        { bubbles: true, cancelable: true, deltaY: -300, clientX: ${x}, clientY: ${y} }));
    }
  })()`);
  await settle();
  const zoomed = await page.evaluate(READ_PICTURE);
  await page.drag({ x, y }, { x: x - 40, y: y - 30 });
  await settle();
  const moved = await page.evaluate(READ_PICTURE);
  expect(
    zoomed.width > before.width * 1.5 && moved.picture.left < zoomed.picture.left - 10,
    'the picture can be zoomed and moved',
    { before: before.picture, zoomed: zoomed.picture, moved: moved.picture }
  );
  await expectReachable(BUTTONS, 'zoomed: the guiding buttons stay on top', {
    count: 3,
    smallest: SMALLEST_BUTTON,
  });
  await expectReachable(`[${PART('grip')}, ${PART('hide')}]`, 'zoomed: the graph stays on top', {
    count: 2,
  });
  await click(`${VIEW}.querySelector('button.absolute.left-4')`);
  await expectPicture(tools, 'after zooming');

  const { width, height } = viewport(size);
  await page.setViewport({ width: height, height: width });
  await settle(700);
  await expectPicture(tools, 'turned');
  await expectReachable(BUTTONS, 'turned: every guiding button can be reached', {
    count: 3,
    smallest: SMALLEST_BUTTON,
  });
  await page.setViewport({ width, height });
  await settle(700);
  await expectPicture(tools, 'turned back');
}

async function checkOtherPictures(tools) {
  const { page, rig, settle, setStage } = tools;
  for (const picture of OTHER_PICTURES) {
    rig.state.picture = picture;
    await page.waitFor(
      `${PICTURE}.naturalWidth === ${picture.width} && ${PICTURE}.naturalHeight === ${picture.height}`,
      'the other picture'
    );
    await settle(3500); // the star positions are asked for every 3 s
    for (const stage of STAGES) {
      await setStage(stage);
      await expectPicture(tools, `${picture.width}x${picture.height}, ${stage}`);
    }
  }
  rig.state.picture = { width: 800, height: 600 };
}

async function checkOtherPages({ page, expect, expectReachable, go, setStage, shot }) {
  for (const route of PAGES) {
    await go(route);
    for (const stage of ['compact', 'expanded']) {
      await setStage(stage);
      const state = await page.evaluate(`(async () => {
        scrollTo(0, document.documentElement.scrollHeight);
        await new Promise((resolve) => setTimeout(resolve, 200));
        const content = document.querySelector('.container.mx-auto')?.getBoundingClientRect();
        scrollTo(0, 0);
        const graph = ${GRAPH}.parentElement.getBoundingClientRect();
        return {
          text: document.body.innerText,
          scrollWidth: document.documentElement.scrollWidth,
          viewportWidth: innerWidth,
          covered: content ? content.bottom - graph.top : 0,
          top: graph.top,
        };
      })()`);
      const problems = findPageProblems({ ...state, exceptions: page.exceptions });
      page.exceptions.length = 0;
      expect(problems.length === 0, `${route}, ${stage}: page without problems`, problems);
      expect(
        state.covered <= 1 && state.top >= 90,
        `${route}, ${stage}: the page can be seen to its end`,
        { covered: state.covered, top: state.top }
      );
      if (route === '/camera') {
        await expectReachable(
          `[...document.querySelector('#exposure').closest('.fixed').querySelectorAll('button')]
            .filter((button) => button.offsetWidth > 40)`,
          `/camera, ${stage}: capture, loop and settings can be reached`,
          { count: 3 }
        );
      }
      await shot(`${route.slice(1)}-${stage}`);
    }
  }
}

// Everything the sky atlas offers, with the graph open
async function checkAtlas({ page, expect, expectReachable, click, settle, setStage, shot }) {
  const toolbarButton = (index) => `${ATLAS('.celestia-atlas-toolbar button')}[${index}]`;
  const expectFree = async (selector, label) => {
    const { part, graph, screen } = await page.evaluate(`(() => {
      const rect = (element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { left, top, right, bottom };
      };
      const [part] = ${ATLAS(selector)};
      return {
        part: part ? rect(part) : null,
        graph: rect(${GRAPH}.parentElement),
        screen: { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
      };
    })()`);
    expect(Boolean(part) && !overlap(part, graph) && inside(part, screen), label, { part, graph });
  };
  // The last control of what opened, scrolled into view inside its own box
  const expectUsableToEnd = async (elements, label) => {
    await page.evaluate(`${elements}.at(-1)?.scrollIntoView({ block: 'nearest' })`);
    await settle(200);
    await expectReachable(`${elements}.slice(-1)`, label, { smallest: 20 });
  };

  await page.evaluate(SHOW_ATLAS(true));
  await page.waitFor(`${ATLAS('.celestia-atlas-toolbar')}.length`, 'the sky atlas', 60000);
  for (const stage of ['compact', 'expanded']) {
    const label = (text) => `atlas, ${stage}: ${text}`;
    await setStage(stage);
    await expectFree('.celestia-atlas-viewer', label('the sky ends at the graph'));
    await expectReachable(
      ATLAS('.celestia-atlas-toolbar button'),
      label('mount, follow, time, layers and framing can be reached'),
      { count: 5, smallest: SMALLEST_BUTTON }
    );
    await expectReachable(
      ATLAS('.celestia-atlas-search button, .celestia-atlas-search input'),
      label('search and coordinates can be reached'),
      { count: 2 }
    );
    await expectReachable(
      `${ATLAS('.celestia-atlas-header button')}.filter((b) => b.innerText.includes('Visible tonight'))`,
      label('Visible tonight can be reached')
    );
    await expectReachable(`[${PART('grip')}, ${PART('hide')}]`, label('the graph can be changed'), {
      count: 2,
    });
    await shot(`atlas-${stage}`);

    await page.evaluate(`(() => {
      const search = document.querySelector('#atlas-search');
      search.value = 'M31';
      search.dispatchEvent(new Event('input'));
    })()`);
    await page.waitFor(`${ATLAS('.celestia-atlas-result')}.length`, 'the search results');
    await expectReachable(
      `${ATLAS('.celestia-atlas-result')}.slice(0, 1)`,
      label('a search result can be reached')
    );
    await click(`${ATLAS('.celestia-atlas-result')}[0]`);
    await settle(600);
    await expectFree('.atlas-sheet', label('the graph leaves the target sheet its room'));
    await expectUsableToEnd(
      ATLAS('.atlas-sheet button:not(:disabled)'),
      label('the target sheet can be used to its end')
    );
    await shot(`atlas-target-${stage}`);

    for (const [name, index] of [
      ['time', 2],
      ['layers', 3],
    ]) {
      await click(toolbarButton(index));
      await expectFree('.atlas-sheet', label(`the graph leaves the ${name} sheet its room`));
      await expectUsableToEnd(
        ATLAS('.atlas-sheet input, .atlas-sheet button'),
        label(`the ${name} sheet can be used to its end`)
      );
      await shot(`atlas-${name}-${stage}`);
      await click(toolbarButton(index));
    }

    await click(`${ATLAS('.celestia-atlas-search button')}[0]`);
    await expectFree('.celestia-atlas-coordinates', label('the graph leaves the coordinates room'));
    await expectUsableToEnd(
      ATLAS('.celestia-atlas-coordinates input, .celestia-atlas-coordinates button'),
      label('the coordinates can be used to their end')
    );
    await shot(`atlas-coordinates-${stage}`);
    await click(`${ATLAS('.celestia-atlas-search button')}[0]`);

    // A sequence target being framed; nothing is written without a tap on "Apply"
    await page.evaluate(SHOW_ATLAS(false));
    await settle();
    await page.evaluate(`Object.assign(${STORE('store')}, {
      skyAtlasPlan: {
        name: 'M 31',
        coordinates: { raDeg: 10.68, decDeg: 41.27, frame: 'J2000' },
        positionAngle: 30,
        edit: { id: 'none', fingerprint: 'none', scrollY: 0 },
      },
      showSkyAtlas: true,
    })`);
    await page.waitFor(`${ATLAS('.editor-actions')}.length`, 'the framing editor');
    await settle(800);
    await expectFree('.editor', label('the graph leaves the framing editor its room'));
    await expectReachable(
      ATLAS('.editor-actions button, .editor button'),
      label('everything of the framing editor can be reached'),
      { count: 8 }
    );
    const sky = await page.evaluate(
      `${ATLAS('.editor')}[0].getBoundingClientRect().top -
        ${ATLAS('.editor-actions')}[0].getBoundingClientRect().bottom`
    );
    expect(sky >= 60, label('the framing editor leaves sky to see'), sky);
    await shot(`atlas-edit-${stage}`);
    await click(`${ATLAS('.editor-actions button')}[0]`);
    await page.evaluate(SHOW_ATLAS(true));
    await settle(600);
  }
  await page.evaluate(SHOW_ATLAS(false));
  expect(page.exceptions.length === 0, 'atlas: no exceptions', page.exceptions);
}

async function checkSize(options, size, measured) {
  const failures = [];
  const app = await openGuidingPage(options, { size });
  const tools = createTools(options, app, size, failures);
  const { page, expect } = tools;
  await app.start('/guider');
  await page.waitFor(`${PICTURE}?.naturalWidth && ${LOCK}`, 'the guide camera picture');
  await page.waitFor(`${STARS}.length === 3`, 'the star positions');
  await tools.setStage('compact');
  await page.waitFor(`${STORE('guiderStore')}.chartInfo?.GuideSteps?.length`, 'the guide steps');
  await page.evaluate(`${CANVAS}.dataset.marked = 'yes'`);

  await checkPageStages(tools, measured);
  await checkGraphControls(tools);
  await checkZoomAndTurn(tools);
  if (OTHER_PICTURE_SIZES.includes(size)) await checkOtherPictures(tools);
  await checkOtherPages(tools);
  await checkAtlas(tools);
  expect(
    await page.evaluate(
      `${GRAPH}.querySelectorAll('canvas').length === 1 && ${CANVAS}.dataset.marked === 'yes'`
    ),
    'it is the same chart all the time'
  );
  await page.close();
  return failures;
}

// Every language where it has the least room: header, legend, settings and the atlas toolbar
async function checkLanguage(options, language) {
  const failures = [];
  const expect = createReport(failures, `guide graph in ${language}`);
  const app = await openGuidingPage(options, { size: LANGUAGE_SIZES[0], language });
  const { page, settle } = app;
  const expectFits = async (root, label) => {
    const problems = await page.evaluate(READ_OVERFLOW(root));
    expect(problems.length === 0, label, problems);
  };
  await app.start('/guider');
  await page.evaluate(WIDE_FONT);
  for (const size of LANGUAGE_SIZES) {
    await page.setViewport(viewport(size));
    await page.evaluate(`${STORE('statusBarStore')}.setGraphStage('compact')`);
    await settle(500);
    await expectFits(PART('header'), `${size}: header and legend`);
    await app.click(PART('settings'));
    await expectFits(DIALOG, `${size}: settings`);
    await page.pressEscape();
    await settle();
    await page.evaluate(SHOW_ATLAS(true));
    await page.waitFor(`${ATLAS('.celestia-atlas-toolbar')}.length`, 'the sky atlas', 60000);
    await page.evaluate(`${STORE('statusBarStore')}.setGraphStage('compact')`);
    await settle(700);
    await expectFits(`${ATLAS('.celestia-atlas-toolbar')}[0]`, `${size}: atlas toolbar`);
    await page.screenshot(
      path.join(options.screenshotDir, 'languages', `${language}-${size}-atlas.png`)
    );
    await page.evaluate(SHOW_ATLAS(false));
    await settle();
  }
  await page.close();
  return failures;
}

/** `only`: names of sizes or languages, all of them by default */
export async function checkGuidingGraphLayout({ only, ...options }) {
  const wanted = (name) => !only || only.includes(name);
  const failures = [];
  const measured = [];
  for (const size of LAYOUT_SIZES.filter(wanted)) {
    failures.push(...(await checkSize(options, size, measured)));
  }
  for (const language of LANGUAGES.filter(wanted)) {
    failures.push(...(await checkLanguage(options, language)));
  }
  if (measured.length) {
    console.log('\nGuide camera picture and graph as painted, in px:');
    console.table(measured);
  }
  return failures;
}
