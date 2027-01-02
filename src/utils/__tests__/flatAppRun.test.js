import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: apiService } = await import('@/services/apiService');
const { useFlatassistantStore } = await import('@/store/flatassistantStore');
const { useToastStore } = await import('@/store/toastStore');
const { runFlatsFromApp } = await import('@/utils/flatAppRun');

const config = (filterId, name) => ({
  filterId,
  name,
  count: 10,
  gain: 100,
  offset: 30,
  binning: '1x1',
  histogramMean: 50,
  meanTolerance: 10,
  minExposure: 0.01,
  maxExposure: 20,
  brightness: 50,
});

function setup(t, { answers, outcomes }) {
  freshPinia();
  const flatsStore = useFlatassistantStore();
  t.mock.method(useToastStore(), 'showToast', () => {});
  const request = t.mock.method(apiService, 'flatAutoExposure', async () => answers.shift());
  t.mock.method(flatsStore, 'waitForCompletion', async () => {
    assert.equal(flatsStore.isRunning, true);
    const { adu, ...outcome } = outcomes.shift();
    flatsStore.currentADU = adu ?? null;
    return { status: {}, error: null, ...outcome };
  });
  const darks = t.mock.method(flatsStore, 'runDarkSeries', async () => null);
  return { flatsStore, request, darks };
}
const run = (filters, darkCount = 0) => ({
  mode: 'AutoExposure',
  keepClosed: false,
  darkCount,
  filters,
});

test('several filters run one after the other, each with its result', async (t) => {
  const { flatsStore, request, darks } = setup(t, {
    answers: [{ Success: true }, apiFailure(500, 'no'), { Success: true }],
    outcomes: [
      { completed: 10, total: 10 },
      { completed: 0, total: 10, adu: 1000 },
    ],
  });
  await runFlatsFromApp(flatsStore, run([config(0, 'L'), config(1, 'R'), config(2, 'G')], 4));
  assert.equal(request.mock.callCount(), 3);
  // Percentages go out as fractions, the filter as the ninth value
  assert.equal(request.mock.calls[0].arguments[3], 0.5);
  assert.equal(request.mock.calls[2].arguments[8], 2);
  assert.deepEqual(flatsStore.filterResults, { 0: 'success', 1: 'failed', 2: 'dim' });
  assert.equal(flatsStore.lastRun.type, 'flats-multi');
  assert.equal(flatsStore.lastRun.success, false);
  assert.deepEqual(flatsStore.lastRun.failedFilterNames, ['R', 'G']);
  // Dark flats only for the filter that got its flats
  assert.deepEqual(
    darks.mock.calls[0].arguments[0].map((job) => job.filterId),
    [0]
  );
  assert.equal(flatsStore.isRunning, false);
});

test('a run of one filter without a wheel keeps its result', async (t) => {
  const { flatsStore } = setup(t, {
    answers: [{ Success: true }],
    outcomes: [{ completed: 10, total: 10 }],
  });
  await runFlatsFromApp(flatsStore, run([config(null, '')]));
  assert.deepEqual(flatsStore.filterResults, { general: 'success' });
  assert.equal(flatsStore.lastRun.success, true);
  assert.equal(flatsStore.appRun.active, false);
});
