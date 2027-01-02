import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const { useCaptureSettings } = await import('@/composables/useCaptureSettings');
const { default: apiService } = await import('@/services/apiService');

const AvailableFilters = [
  { Id: 0, Name: 'L' },
  { Id: 1, Name: 'Ha' },
];
const wheel = (id, IsMoving = false) => ({
  Connected: true,
  IsMoving,
  AvailableFilters,
  SelectedFilter: AvailableFilters[id],
});

function setup(t, { answer = { Success: true }, cameraInfo = {} } = {}) {
  freshPinia();
  const store = apiStore();
  store.cameraInfo = { Connected: true, GainMin: 0, GainMax: 100, ...cameraInfo };
  store.profileInfo = { CameraSettings: {}, SnapShotControlSettings: { Gain: 50, Save: false } };
  store.filterInfo = wheel(0);
  t.mock.method(useToastStore(), 'showToast', () => {});
  t.mock.method(store, 'refreshDeviceInfo', async () => {});
  const change = t.mock.method(apiService, 'changeFilter', async () => answer);
  const { result: capture, unmount } = mountComposable(() => useCaptureSettings(), {
    plugins: [i18n],
  });
  t.after(unmount);
  return { capture, store, change, unmount };
}

test('a filter counts as changed only once the wheel reports it', async (t) => {
  const { capture, store, change } = setup(t);
  await capture.setFilter(1);
  assert.equal(capture.filterName, 'Ha');
  assert.equal(capture.filterMoving, true);
  // A poll from before the wheel started
  store.filterInfo = wheel(0);
  await nextTick();
  assert.equal(capture.filterMoving, true);
  assert.equal(capture.filterName, 'Ha');
  await capture.setFilter(0);
  assert.equal(change.mock.callCount(), 1, 'no second change on the way');
  store.filterInfo = wheel(1);
  await nextTick();
  assert.equal(capture.filterMoving, false);
  assert.equal(capture.filterName, 'Ha');
});

test('a wheel that stops elsewhere or a refused change shows the real filter', async (t) => {
  const { capture, store } = setup(t);
  await capture.setFilter(1);
  store.filterInfo = wheel(0, true);
  await nextTick();
  store.filterInfo = wheel(0);
  await nextTick();
  assert.equal(capture.filterMoving, false);
  assert.equal(capture.filterName, 'L');

  const refused = setup(t, { answer: apiFailure(409, { Error: 'busy' }) }).capture;
  await refused.setFilter(1);
  assert.equal(refused.filterMoving, false);
  assert.equal(refused.filterName, 'L');
});

test('a wheel that never reports the filter does not block for good', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { capture } = setup(t);
  await capture.setFilter(1);
  t.mock.timers.tick(60_000);
  assert.equal(capture.filterMoving, false);
  assert.equal(capture.filterName, 'L');
});

test('a camera with fixed gains says so', (t) => {
  assert.equal(setup(t).capture.gainIsList, false);
  assert.equal(setup(t, { cameraInfo: { Gains: [100, 200] } }).capture.gainIsList, true);
});

test('a series keeps reading the current gain after the page was built anew', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { capture: before, unmount } = setup(t);
  t.mock.method(apiService, 'profileChangeValue', async () => ({ Success: true }));
  const { readForCapture } = before;
  unmount();
  const { result: after, unmount: leave } = mountComposable(() => useCaptureSettings(), {
    plugins: [i18n],
  });
  t.after(leave);
  after.setGain(80);
  assert.equal(readForCapture().gain, 80);
});
