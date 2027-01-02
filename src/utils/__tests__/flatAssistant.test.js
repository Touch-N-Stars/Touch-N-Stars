import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flatConfig,
  flatFields,
  flatLevel,
  flatLevelBounds,
  flatMode,
  flatProfileWrite,
  flatRunRows,
  setupFromOldSettings,
  unfinishedFilterIds,
} from '../flatAssistant.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, String(actual));

const PROFILE = {
  CameraSettings: { Gain: 100, Offset: 30, MinFlatExposureTime: 0.2, MaxFlatExposureTime: 8 },
  FlatWizardSettings: { FlatCount: 25, HistogramMeanTarget: 0.5, HistogramTolerance: 0.1 },
  FilterWheelSettings: {
    FilterWheelFilters: [
      {
        FlatWizardFilterSettings: {
          Gain: -1,
          Offset: 12,
          HistogramMeanTarget: 0.4,
          HistogramTolerance: 0.1,
          MinFlatExposureTime: 0.01,
          MaxFlatExposureTime: 20,
        },
      },
    ],
  },
};

test('the tolerance is a part of the target, as in N.I.N.A.', () => {
  const { low, high } = flatLevelBounds(50, 10);
  near(low, 0.45);
  near(high, 0.55);
  const values = { histogramMean: 40, meanTolerance: 10 };
  assert.equal(flatLevel(350, 1000, values), 'dim');
  assert.equal(flatLevel(370, 1000, values), 'ok');
  assert.equal(flatLevel(450, 1000, values), 'bright');
  assert.equal(flatLevel(null, 1000, values), null);
});

test('light and adjustment give the mode of N.I.N.A.', () => {
  assert.equal(flatMode({ light: 'panel', adjust: 'brightness' }), 'AutoBrightness');
  assert.equal(flatMode({ light: 'panel', adjust: 'exposure' }), 'AutoExposure');
  assert.equal(flatMode({ light: 'tablet', adjust: 'brightness' }), 'AutoExposure');
  assert.equal(flatMode({ light: 'sky', adjust: 'brightness' }), 'SkyFlat');
});

test('the single form of older versions keeps its mode and takes the current filter', () => {
  const setup = setupFromOldSettings({
    activeMode: 'single',
    selectedOption: 'AutoBrightness',
    keepClosed: true,
    brightness: 70,
    multiMode: { activeFilterIds: [1, 2], filterConfigs: { 0: { count: 5 } } },
  });
  assert.equal(setup.light, 'panel');
  assert.equal(setup.adjust, 'brightness');
  assert.equal(setup.keepClosed, true);
  assert.equal(setup.filterIds, null);
  assert.deepEqual(setup.configs, { general: { brightness: 70 } });
});

test('the multi form of older versions keeps its filters and their values', () => {
  const setup = setupFromOldSettings({
    activeMode: 'multi',
    multiMode: {
      selectedMode: 'SkyFlat',
      activeFilterIds: [2, 0],
      filterConfigs: { 2: { count: 5 } },
    },
  });
  assert.equal(setup.light, 'sky');
  assert.deepEqual(setup.filterIds, [2, 0]);
  assert.equal(setup.configs[2].count, 5);
});

test('own values win over the profile, missing ones do not', () => {
  const config = flatConfig(PROFILE, 0, { count: 7, gain: undefined });
  assert.equal(config.count, 7);
  assert.equal(config.gain, 100);
  assert.equal(config.histogramMean, 40);
  assert.equal(flatConfig(PROFILE, 0).count, 25);
});

test('without a filter wheel the general values of the profile apply', () => {
  const config = flatConfig(PROFILE, null);
  assert.equal(config.gain, 100);
  assert.equal(config.offset, 30);
  assert.equal(config.minExposure, 0.2);
  assert.equal(config.maxExposure, 8);
  assert.equal(config.histogramMean, 50);
});

test('profile writes go to the filter, percentages as fractions', () => {
  const base = 'FilterWheelSettings-FilterWheelFilters-3-FlatWizardFilterSettings';
  assert.deepEqual(flatProfileWrite(PROFILE, 3, 'histogramMean', 45), {
    path: `${base}-HistogramMeanTarget`,
    value: '0.45',
  });
  assert.equal(flatProfileWrite(PROFILE, 3, 'gain', 100).value, '-1');
  assert.equal(flatProfileWrite(PROFILE, 3, 'gain', 120).value, '120');
  assert.equal(flatProfileWrite(PROFILE, 3, 'binning', '2x2'), null);
  assert.equal(
    flatProfileWrite(PROFILE, null, 'maxExposure', 5).path,
    'CameraSettings-MaxFlatExposureTime'
  );
  assert.equal(flatProfileWrite(PROFILE, null, 'gain', 5), null);
});

test('only the fields of the mode are shown', () => {
  assert.ok(flatFields('AutoBrightness', true).includes('maxBrightness'));
  assert.ok(!flatFields('AutoBrightness', true).includes('maxExposure'));
  assert.ok(flatFields('AutoExposure', true).includes('brightness'));
  assert.ok(!flatFields('AutoExposure', false).includes('brightness'));
});

test('the rows of a run come from the plugin', () => {
  const rows = flatRunRows({
    Filters: [
      { FilterId: 0, FilterName: 'L', State: 'success', Completed: 20, Count: 20 },
      { FilterId: 1, FilterName: 'R', State: 'dim', Completed: 0, Count: 20, Error: 'no light' },
      { FilterId: null, State: 'odd', Completed: -1, Count: 20 },
    ],
  });
  assert.deepEqual(
    rows.map((row) => [row.name, row.state, row.done]),
    [
      ['L', 'success', 20],
      ['R', 'dim', 0],
      ['', 'failed', 0],
    ]
  );
  assert.equal(rows[1].error, 'no light');
  assert.deepEqual(unfinishedFilterIds(rows), [1, null]);
});

test('a run the app drives itself has rows too', () => {
  const rows = flatRunRows(
    { State: 'Running', CompletedIterations: 3 },
    {
      filters: [
        { filterId: 0, name: 'L', count: 10 },
        { filterId: 1, name: 'R', count: 10 },
        { filterId: 2, name: 'G', count: 10 },
      ],
      results: { 0: 'success' },
      currentId: 1,
    }
  );
  assert.deepEqual(
    rows.map((row) => [row.state, row.done]),
    [
      ['success', 10],
      ['running', 3],
      ['pending', 0],
    ]
  );
});
