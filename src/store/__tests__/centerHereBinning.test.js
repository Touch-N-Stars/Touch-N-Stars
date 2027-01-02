import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useCameraStore } = await import('@/store/cameraStore');
const { useFramingStore } = await import('@/store/framingStore');
const { default: apiService } = await import('@/services/apiService');

function setup(t, answer = { Success: true }) {
  freshPinia();
  apiStore().cameraInfo = { Connected: true, BinX: 1, BinY: 1 };
  const set = t.mock.method(apiService, 'setBinningMode', async () => answer);
  // No reading of the camera, so one call is enough
  t.mock.method(apiService, 'cameraAction', async () => ({ Success: true }));
  const modes = () => set.mock.calls.map((call) => call.arguments[0]);
  return { cameraStore: useCameraStore(), framingStore: useFramingStore(), modes };
}

test('the binning comes back after "Center here", also with its overlay closed', async (t) => {
  const { cameraStore, framingStore, modes } = setup(t);
  cameraStore.slewModal = true;
  framingStore.isSlewingAndCentering = true;
  apiStore().cameraInfo = { Connected: true, BinX: 2, BinY: 2 };
  cameraStore.slewModal = false;
  framingStore.isSlewingAndCentering = false;
  assert.equal(await cameraStore.binningRestored(), true);
  assert.deepEqual(modes(), ['1x1']);
});

test('other centerings and another backend leave the binning alone', (t) => {
  const { cameraStore, framingStore, modes } = setup(t);
  framingStore.isSlewingAndCentering = true;
  framingStore.isSlewingAndCentering = false;
  cameraStore.slewModal = true;
  framingStore.isSlewingAndCentering = true;
  cameraStore.resetCaptureState();
  framingStore.isSlewingAndCentering = false;
  assert.deepEqual(modes(), []);
});

test('a binning that did not come back is told to who waits for it', async (t) => {
  const { cameraStore, framingStore } = setup(t, apiFailure(499));
  cameraStore.slewModal = true;
  framingStore.isSlewingAndCentering = true;
  framingStore.isSlewingAndCentering = false;
  assert.equal(await cameraStore.binningRestored(), false);
});
