import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { default: apiService } = await import('@/services/apiService');
const { apiStore } = await import('@/store/store');
const { useFlatassistantStore } = await import('@/store/flatassistantStore');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useToastStore } = await import('@/store/toastStore');
const { useFlatSetup } = await import('@/composables/useFlatSetup');

const AvailableFilters = [
  { Id: 0, Name: 'L' },
  { Id: 1, Name: 'Ha' },
];
const wizard = (HistogramMeanTarget) => ({
  FlatWizardFilterSettings: {
    Gain: -1,
    Offset: -1,
    HistogramMeanTarget,
    HistogramTolerance: 0.1,
    MinFlatExposureTime: 0.01,
    MaxFlatExposureTime: 20,
    MinAbsoluteFlatDeviceBrightness: 0,
    MaxAbsoluteFlatDeviceBrightness: 255,
  },
});

function setup(t, { flats = {}, plugin = true, answer = { Success: true } } = {}) {
  freshPinia();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = apiStore();
  const flatsStore = useFlatassistantStore();
  const settingsStore = useSettingsStore();
  Object.assign(settingsStore.flats, flats);
  store.isPINS = false;
  store.cameraInfo = { Connected: true };
  store.filterInfo = { Connected: true, AvailableFilters, SelectedFilter: AvailableFilters[1] };
  store.flatdeviceInfo = { Connected: true, MaxBrightness: 255 };
  store.profileInfo = {
    CameraSettings: { Gain: 100, Offset: 30 },
    FlatWizardSettings: { FlatCount: 25, DarkFlatCount: 5 },
    FilterWheelSettings: { FilterWheelFilters: [wizard(0.5), wizard(0.4)] },
  };
  flatsStore.serverWorkflow = plugin;
  t.mock.method(useToastStore(), 'showToast', () => {});
  const write = t.mock.method(apiService, 'profileChangeValue', async () => answer);
  const run = t.mock.method(flatsStore, 'startServerRun', async () => true);
  const { result, unmount } = mountComposable(() => useFlatSetup(), { plugins: [i18n] });
  t.after(unmount);
  const settle = async () => {
    t.mock.timers.tick(1000);
    for (let i = 0; i < 40; i++) await Promise.resolve();
  };
  return { setup: result, store, flatsStore, settingsStore, write, run, settle };
}

test('without a choice it takes the current filter and the connected panel', (t) => {
  const { setup: flat, settingsStore } = setup(t);
  assert.deepEqual(flat.selectedIds, [1]);
  assert.equal(flat.light, 'panel');
  assert.equal(flat.mode, 'AutoExposure');
  assert.equal(flat.count, 25);
  // Looking at the page stores nothing
  assert.equal(settingsStore.flats.setup, null);
});

test('filters run in the order of the wheel', async (t) => {
  const { setup: flat, run } = setup(t);
  flat.toggleFilter(0);
  assert.deepEqual(flat.selectedIds, [0, 1]);
  assert.equal(flat.total, 50);
  await flat.start();
  const payload = run.mock.calls[0].arguments[0];
  assert.deepEqual(
    payload.filters.map((filter) => [filter.filterId, filter.count, filter.histogramMean]),
    [
      [0, 25, 50],
      [1, 25, 40],
    ]
  );
  assert.equal(payload.darkCount, 5);
});

test('a plugin that takes one filter per run gets one', (t) => {
  const { setup: flat } = setup(t, {
    plugin: false,
    flats: { activeMode: 'multi', multiMode: { activeFilterIds: [0, 1] } },
  });
  assert.deepEqual(flat.selectedIds, [0]);
  flat.toggleFilter(1);
  assert.deepEqual(flat.selectedIds, [1]);
  assert.equal(flat.darksAvailable, false);
});

test('nothing starts without a filter, without the panel, or beside a sequence', async (t) => {
  const { setup: flat, store, run } = setup(t);
  flat.toggleFilter(1);
  assert.ok(flat.blocker);
  await flat.start();
  flat.toggleFilter(1);
  assert.equal(flat.blocker, '');
  flat.light = 'panel';
  store.flatdeviceInfo = { Connected: false };
  assert.ok(flat.blocker);
  await flat.start();
  assert.equal(run.mock.callCount(), 0);
  flat.light = 'tablet';
  assert.equal(flat.blocker, '');
});

test('sky flats go without dark flats', async (t) => {
  const { setup: flat, run } = setup(t);
  flat.light = 'sky';
  await flat.start();
  assert.equal(run.mock.calls[0].arguments[0].mode, 'SkyFlat');
  assert.equal(run.mock.calls[0].arguments[0].darkCount, 0);
});

test('a value counts at once and is saved once', async (t) => {
  const { setup: flat, write, settle } = setup(t);
  flat.setValue(1, 'histogramMean', 45);
  flat.setValue(1, 'histogramMean', 46);
  assert.equal(flat.configOf(1).histogramMean, 46);
  await settle();
  assert.equal(write.mock.callCount(), 1);
  assert.equal(write.mock.calls[0].arguments[1], '0.46');
});

test('a refused value falls back to the profile', async (t) => {
  const { setup: flat, settle } = setup(t, { answer: apiFailure(500, 'no') });
  flat.setValue(1, 'histogramMean', 45);
  await settle();
  assert.equal(flat.configOf(1).histogramMean, 40);
});

test('the values of one filter can be used for all chosen ones', async (t) => {
  const { setup: flat, write, settle } = setup(t);
  flat.toggleFilter(0);
  flat.setValue(1, 'binning', '2x2');
  flat.setValue(1, 'count', 10);
  assert.equal(flat.countsDiffer, true);
  flat.copyToSelected(1);
  assert.equal(flat.countsDiffer, false);
  assert.equal(flat.configOf(0).binning, '2x2');
  assert.equal(flat.configOf(0).histogramMean, 40);
  await settle();
  // Only what differs is written
  assert.equal(write.mock.callCount(), 1);
});

test('no brightness goes beyond what the panel can do', (t) => {
  const { setup: flat, store } = setup(t);
  store.flatdeviceInfo = { Connected: true, MaxBrightness: 100 };
  assert.equal(flat.configOf(1).maxBrightness, 100);
});

test('the number of flats applies to every chosen filter', (t) => {
  const { setup: flat } = setup(t);
  flat.toggleFilter(0);
  flat.setValue(0, 'count', 3);
  flat.count = 30;
  assert.equal(flat.configOf(0).count, 30);
  assert.equal(flat.total, 60);
});
