import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const { useCameraDefaults } = await import('@/composables/useCameraDefaults');
const { binningChanging } = await import('@/utils/cameraBinning');
const { default: apiService } = await import('@/services/apiService');

function setup(t, { settings = {}, answer = { Success: true }, axesAfter = 2 } = {}) {
  freshPinia();
  const store = apiStore();
  store.isPINS = false;
  store.currentApiVersion = '2.2.15.0';
  store.cameraInfo = { Connected: true, Gain: 100, GainMin: 0, BinX: 1, BinY: 1 };
  store.profileInfo = { CameraSettings: settings };
  t.mock.method(useToastStore(), 'showToast', () => {});
  const profile = t.mock.method(apiService, 'profileChangeValue', async () => ({ Success: true }));
  const readout = t.mock.method(apiService, 'setReadoutModeType', async () => answer);
  const binning = t.mock.method(apiService, 'setBinningMode', async () => answer);
  // Like INDI cameras on PINS: the first call changes one axis, the second completes it
  t.mock.method(apiService, 'cameraAction', async () => ({
    Success: true,
    Response: { BinX: binning.mock.callCount() < axesAfter ? 1 : 2, BinY: 2 },
  }));
  const { result, unmount } = mountComposable(() => useCameraDefaults(), { plugins: [i18n] });
  t.after(unmount);
  const args = (mock) => mock.mock.calls.map((call) => call.arguments);
  return { ...result, store, written: () => args(profile), readout, binning, args };
}

test('-1 or nothing in the profile shows the gain the camera has', (t) => {
  assert.equal(setup(t, { settings: { Gain: -1 } }).gainValue.value, 100);
  assert.equal(setup(t).gainValue.value, 100);
  assert.equal(setup(t, { settings: { Gain: 0 } }).gainValue.value, 0);
});

test('the readout mode goes to the camera and the profile, only for the wanted pictures', async (t) => {
  const { saveReadoutMode, readout, written, args } = setup(t);
  await saveReadoutMode({ value: '2' }, ['snapshot']);
  assert.deepEqual(args(readout), [['snapshot', 2]]);
  assert.deepEqual(written(), [['CameraSettings-ReadoutModeForSnapImages', 2]]);
});

test('a refused readout mode or binning leaves the profile alone and the select as it was', async (t) => {
  const { saveReadoutMode, saveBinning, written, saving } = setup(t, {
    settings: { ReadoutModeForNormalImages: 1 },
    answer: apiFailure(409, { Error: 'Camera is exposing' }),
  });
  const mode = { value: '2' };
  await saveReadoutMode(mode, ['image']);
  assert.equal(mode.value, '1');
  const bin = { value: '2x2' };
  await saveBinning(bin);
  assert.equal(bin.value, '1x1');
  assert.deepEqual(written(), []);
  assert.equal(saving.value, false);
});

test('binning is set on the camera, in the profile and shown at once', async (t) => {
  const { saveBinning, binningValue, written, store, binning, args } = setup(t);
  await saveBinning({ value: '2x2' });
  assert.deepEqual(args(binning), [['2x2'], ['2x2']], 'repeated until both axes are set');
  assert.equal(binningValue.value, '2x2');
  // A poll from before the change does not flash the old value
  store.cameraInfo = { ...store.cameraInfo, BinY: 2 };
  assert.equal(binningValue.value, '2x2');
  assert.deepEqual(written(), [
    ['CameraSettings-BinningX', 2],
    ['CameraSettings-BinningY', 2],
  ]);
});

test('a binning the camera never takes is an error and stays out of the profile', async (t) => {
  const { saveBinning, written, binning } = setup(t, { axesAfter: Infinity });
  const bin = { value: '2x2' };
  const change = saveBinning(bin);
  assert.equal(binningChanging.value, true, 'the shutter waits');
  await change;
  assert.equal(binning.mock.callCount(), 3);
  assert.equal(bin.value, '1x1');
  assert.deepEqual(written(), []);
  assert.equal(useToastStore().showToast.mock.callCount(), 1);
  assert.equal(binningChanging.value, false);
});

test('a binning request the app cancelled itself stays out of the profile', async (t) => {
  const { saveBinning, written } = setup(t, { answer: apiFailure(499) });
  const bin = { value: '2x2' };
  await saveBinning(bin);
  assert.equal(bin.value, '1x1');
  assert.deepEqual(written(), []);
  assert.equal(useToastStore().showToast.mock.callCount(), 0);
});
