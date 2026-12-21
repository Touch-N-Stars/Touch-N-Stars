import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from 'vue';
import { setActivePinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import { freshPinia, installBrowserGlobals } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
window.localStorage = globalThis.localStorage;

const { useStatusBarStore } = await import('@/store/statusBarStore');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useGuiderStore } = await import('@/store/guiderStore');
const { orientation } = await import('@/composables/useOrientation');

function setup() {
  freshPinia();
  return useStatusBarStore();
}

test('the guiding page opens with RMS only and leaves a closed global graph closed', () => {
  const bar = setup();
  assert.equal(bar.graphStage, 'collapsed');
  bar.setGuidingPageTab('showGuiding');
  assert.equal(bar.graphStage, 'minimal');
  assert.equal(useGuiderStore().showGuiderGraph, false);
  bar.setGuidingPageTab(null);
  assert.equal(bar.graphStage, 'collapsed');
  assert.equal(useGuiderStore().showGuiderGraph, false);
});

test('both contexts keep a size of their own', () => {
  const bar = setup();
  bar.openPanel('guider');
  bar.setGraphStage('expanded');

  bar.setGuidingPageTab('showGuiding');
  assert.equal(bar.graphStage, 'minimal');
  bar.setGraphStage('collapsed');
  bar.setGuidingPageTab(null);
  assert.equal(bar.graphStage, 'expanded');

  bar.setGraphStage('compact');
  bar.setGuidingPageTab('showGuiding');
  assert.equal(bar.graphStage, 'minimal');
  bar.setGraphStage('expanded');
  bar.setGuidingPageTab(null);
  assert.equal(bar.graphStage, 'compact');
});

test('the status bar opens the graph at the size it had', () => {
  const bar = setup();
  bar.openPanel('guider');
  bar.setGraphStage('expanded');
  bar.togglePanel('guider');
  assert.equal(bar.graphStage, 'collapsed');
  bar.togglePanel('guider');
  assert.equal(bar.graphStage, 'expanded');
});

test('dragging goes through the stages and stops at the ends', () => {
  const bar = setup();
  for (const page of [null, 'showGuiding']) {
    bar.setGuidingPageTab(page);
    bar.setGraphStage('compact');
    const seen = [1, 1, -1, -1, -1].map((direction) => {
      bar.stepGraphStage(direction);
      return bar.graphStage;
    });
    assert.deepEqual(seen, [
      'expanded',
      'expanded',
      'compact',
      'minimal',
      page ? 'minimal' : 'collapsed',
    ]);
  }
});

test('leaving the guiding page brings the panel from before back', () => {
  const bar = setup();
  bar.openPanel('mount');
  bar.setGuidingPageTab('showGuiding');
  assert.equal(bar.isPanelOpen('mount'), false);
  assert.equal(bar.graphStage, 'minimal');

  // A panel opened there takes the place of the graph and stays there
  bar.togglePanel('camera');
  assert.equal(bar.isPanelOpen('camera'), true);
  assert.equal(bar.graphStage, 'collapsed');
  bar.setGuidingPageTab(null);
  assert.equal(bar.isPanelOpen('mount'), true);
  assert.equal(bar.isPanelOpen('camera'), false);
});

test('the graph returns to the guiding page once the other panel closes', () => {
  const bar = setup();
  bar.setGuidingPageTab('showGuiding');
  bar.openPanel('camera');
  bar.togglePanel('camera');
  assert.equal(bar.graphStage, 'minimal');

  bar.openPanel('camera');
  bar.togglePanel('guider');
  assert.equal(bar.isPanelOpen('camera'), false);
  assert.equal(bar.graphStage, 'minimal');
});

test('the settings tab of the guiding page hides the graph until it is asked for', () => {
  const bar = setup();
  bar.setGuidingPageTab('showGuiding');
  bar.setGuidingPageTab('showSettings');
  assert.equal(bar.graphStage, 'collapsed');
  bar.togglePanel('guider');
  assert.equal(bar.graphStage, 'minimal');
  assert.equal(bar.graphInPage, false);
  bar.setGuidingPageTab('showGuiding');
  assert.equal(bar.graphInPage, true);
  assert.equal(bar.activePanel, null);
});

test('the sizes survive a restart, older settings start with RMS only', async () => {
  const start = () => {
    const pinia = freshPinia();
    pinia.use(piniaPluginPersistedstate);
    createApp({}).use(pinia);
    setActivePinia(pinia);
    return useSettingsStore();
  };
  localStorage.setItem('settings', JSON.stringify({ language: 'de' }));
  let settings = start();
  assert.deepEqual(
    { ...settings.guidingGraph },
    {
      globalSize: 'minimal',
      pageSize: 'minimal',
    }
  );

  const bar = useStatusBarStore();
  bar.openPanel('guider');
  bar.setGraphStage('expanded');
  bar.setGuidingPageTab('showGuiding');
  bar.setGraphStage('collapsed');
  settings.$persist();

  settings = start();
  assert.deepEqual(
    { ...settings.guidingGraph },
    {
      globalSize: 'expanded',
      pageSize: 'minimal',
    }
  );
  assert.equal(useStatusBarStore().graphStage, 'collapsed');
});

test('a hidden series stays hidden in both contexts until it is switched on again', () => {
  const bar = setup();
  const guider = useGuiderStore();
  guider.toggleGraphSeries('dec');
  guider.toggleGraphSeries('dither');
  bar.setGuidingPageTab('showGuiding');
  assert.deepEqual(guider.hiddenGraphSeries, ['dec', 'dither']);
  guider.toggleGraphSeries('dec');
  bar.setGuidingPageTab(null);
  assert.deepEqual(guider.hiddenGraphSeries, ['dither']);
});

test('the room a page asks for does not touch the size that is remembered', () => {
  const bar = setup();
  bar.openPanel('guider');
  bar.setGraphStage('expanded');
  bar.pageRoom = 430;
  assert.equal(bar.graphStage, 'expanded');
  bar.pageRoom = 0;
  assert.equal(bar.graphStage, 'expanded');
});

test('the page of another guider opens the graph and brings the panel from before back', () => {
  const bar = setup();
  bar.openPanel('mount');
  bar.showGraphForPage();
  assert.equal(bar.graphStage, 'minimal');
  assert.equal(bar.graphInPage, false);
  bar.showGraphForPage(); // reported again, it does not forget the panel
  bar.leaveGraphPage();
  assert.equal(bar.currentPanel, 'mount');

  // Leaving a page that never opened it changes nothing
  bar.leaveGraphPage();
  assert.equal(bar.currentPanel, 'mount');
});

test('what the user opens or closes on the page of another guider stays', () => {
  const bar = setup();
  bar.showGraphForPage();
  bar.setGraphStage('collapsed');
  bar.leaveGraphPage();
  assert.equal(bar.currentPanel, null);

  bar.showGraphForPage();
  bar.togglePanel('camera');
  bar.leaveGraphPage();
  assert.equal(bar.currentPanel, 'camera');
});

test('resizing the graph on the page of another guider does not keep it open', () => {
  const bar = setup();
  bar.openPanel('mount');
  bar.showGraphForPage();
  bar.setGraphStage('compact');
  bar.stepGraphStage(1);
  assert.equal(bar.graphStage, 'expanded');
  bar.leaveGraphPage();
  assert.equal(bar.currentPanel, 'mount');
});

test('a dismissed panel does not come back when the guiding page is left', () => {
  const bar = setup();
  bar.openPanel('mount');
  bar.setGuidingPageTab('showGuiding');
  bar.openPanel('mount');
  bar.dismissPanel('mount');
  assert.equal(bar.currentPanel, null);
  bar.setGuidingPageTab(null);
  assert.equal(bar.currentPanel, null);

  // Only this one: another panel of the page before stays
  bar.openPanel('camera');
  bar.setGuidingPageTab('showGuiding');
  bar.openPanel('mount');
  bar.dismissPanel('mount');
  bar.setGuidingPageTab(null);
  assert.equal(bar.currentPanel, 'camera');
});

test('a graph reduced to its header by the page does not ask for its curves', () => {
  const bar = setup();
  const guider = useGuiderStore();
  const before = orientation.value;
  orientation.value = { width: 360, height: 640 };
  try {
    bar.setGraphStage('compact');
    assert.equal(guider.showGuiderGraph, true);
    bar.pageRoom = 430;
    assert.equal(bar.graphIsStrip, true);
    assert.equal(guider.showGuiderGraph, false);
    bar.pageRoom = 0;
    assert.equal(guider.showGuiderGraph, true);
  } finally {
    orientation.value = before;
  }
});

test('native frame and PHD2 use the drawer without polling for an RMS-only strip', () => {
  const bar = setup();
  const guider = useGuiderStore();
  bar.openPanel('mount');
  bar.setGuidingPageTab('showGuiding');
  assert.equal(guider.showGuiderGraph, false);
  bar.togglePanel('guider');
  assert.equal(bar.graphStage, 'compact');
  assert.equal(guider.showGuiderGraph, true);
  bar.setGuidingPageTab('native');
  assert.equal(bar.graphStage, 'collapsed');
  assert.equal(guider.showGuiderGraph, false);
  bar.setGuidingPageTab(null);
  assert.equal(bar.currentPanel, 'mount');
});
