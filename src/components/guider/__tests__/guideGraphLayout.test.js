import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  arrangeControls,
  graphBecomesStrip,
  graphMaxHeight,
  needsInlineSettings,
} from '../guideGraphLayout.js';
import { GUIDE_GRAPH_SERIES } from '../guideGraphSeries.js';

const picture = ({ width, height, aspect = 4 / 3 }, { side, thickness }) => {
  const w = side === 'right' ? width - thickness : width;
  const h = side === 'top' ? height - thickness : height;
  return { width: Math.min(w, h * aspect), height: Math.min(h, w / aspect) };
};

test('the buttons stand where the picture stays larger', () => {
  assert.equal(arrangeControls({ width: 800, height: 300, buttons: 3 }).side, 'right');
  assert.equal(arrangeControls({ width: 360, height: 600, buttons: 3 }).side, 'top');
});

test('the picture keeps a useful size in every area from the smallest phone on', () => {
  for (let width = 230; width <= 1900; width += 50) {
    for (let height = 200; height <= 1000; height += 50) {
      for (const buttons of [3, 4, 7]) {
        for (const aspect of [4 / 3, 16 / 9, 1, 3 / 4]) {
          const area = { width, height, buttons, aspect };
          const placed = arrangeControls(area);
          const { width: w, height: h } = picture(area, placed);
          assert.ok(w >= 50 && h >= 50, JSON.stringify({ area, placed }));
          assert.ok(placed.button >= 38 && placed.button <= 48);
          assert.ok(placed.perLine >= 1 && placed.perLine <= buttons);
        }
      }
    }
  }
});

test('an area that is not measured yet gets a layout as well', () => {
  const { side, perLine, thickness } = arrangeControls({ width: 0, height: 0, buttons: 7 });
  assert.deepEqual([side, perLine, thickness], ['top', 7, 56]);
});

test('short landscape screens reserve space above the bottom drawer', () => {
  const height = graphMaxHeight({
    inPage: true,
    isLandscape: true,
    pageRoom: 0,
    fullScreen: false,
  });
  assert.match(height, /max\(5rem, .*subnav-offset.*8\.5rem/);
});

test('the graph shrinks to its header only when a page needs the room', () => {
  const upright = { viewportHeight: 568, isLandscape: false };
  assert.equal(graphBecomesStrip({ ...upright, pageRoom: 0 }), false);
  assert.equal(graphBecomesStrip({ ...upright, pageRoom: 430 }), true);
  assert.equal(
    graphBecomesStrip({ viewportHeight: 1024, isLandscape: false, pageRoom: 430 }),
    false
  );
  assert.equal(graphBecomesStrip({ viewportHeight: 320, isLandscape: true, pageRoom: 230 }), true);
});

test('the height of the graph leaves the page what it asks for', () => {
  const global = { inPage: false, isLandscape: false, fullScreen: true };
  assert.match(graphMaxHeight({ ...global, pageRoom: 430 }), /^min\(60vh, .* - 430px\)\)$/);
  assert.doesNotMatch(graphMaxHeight({ ...global, pageRoom: 0 }), /subnav/);
  assert.match(
    graphMaxHeight({ inPage: true, isLandscape: false, pageRoom: 0, fullScreen: false }),
    /^min\(44vh, .*subnav-offset/
  );
});

test('every series of the legend has a full name', () => {
  const { series } = JSON.parse(
    fs.readFileSync(new URL('../../../locales/en.json', import.meta.url), 'utf8')
  ).components.guider.graphPanel;
  assert.deepEqual(GUIDE_GRAPH_SERIES.map(({ id }) => id).sort(), Object.keys(series).sort());
});

test('only low landscape screens replace the settings tab with a button', () => {
  assert.equal(needsInlineSettings({ width: 568, height: 320 }), true);
  assert.equal(needsInlineSettings({ width: 640, height: 360 }), true);
  assert.equal(needsInlineSettings({ width: 640, height: 361 }), false);
  assert.equal(needsInlineSettings({ width: 320, height: 360 }), false);
});
