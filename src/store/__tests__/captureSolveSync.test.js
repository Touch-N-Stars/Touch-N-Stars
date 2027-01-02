import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useCameraStore } = await import('@/store/cameraStore');
const { useImagetStore } = await import('@/store/imageStore');
const { useMountStore } = await import('@/store/mountStore');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useToastStore } = await import('@/store/toastStore');

// What the Advanced API answers after a failed solve: a result object without Coordinates.
const FAILED_SOLVE = { Success: false, Orientation: 0, PositionAngle: 0, Pixscale: 0 };
const SOLVED = {
  Success: true,
  PositionAngle: 12,
  Pixscale: 5.7,
  Coordinates: { RADegrees: 274.4, Dec: 88.27 },
};

// Runs one capture with plate solving and returns what it did. The new image is already there
// when the result is asked for, so a working capture needs exactly one request.
async function captureWithSolve(t, solveResult, { syncToMount }) {
  freshPinia();
  apiStore().profileInfo = { SnapShotControlSettings: { Save: false } };
  const settingsStore = useSettingsStore();
  settingsStore.camera.useSolve = true;
  settingsStore.camera.useSyncSolveToMount = syncToMount;

  const cameraStore = useCameraStore();
  const imageStore = useImagetStore();
  imageStore.imageData = 'blob:old';
  imageStore.isImageFetching = true;
  const sync = t.mock.method(useMountStore(), 'syncCoordinates', async () => ({ success: true }));

  let requests = 0;
  const fakeApi = {
    startCapture: async () => ({ Success: true }),
    getImageData: async () => {
      requests++;
      // Ends a capture that keeps asking, so a regression fails instead of running on.
      if (requests > 1) cameraStore.resetCaptureState();
      imageStore.imageData = 'blob:new';
      return { Success: true, Response: { PlateSolveResult: solveResult } };
    },
  };
  await cameraStore.capturePhoto(fakeApi, 0.01, 100, true);

  return { cameraStore, requests, sync, toastStore: useToastStore() };
}

for (const syncToMount of [true, false]) {
  test(`a failed solve ends the capture and is reported (sync to mount: ${syncToMount})`, async (t) => {
    const { cameraStore, requests, sync, toastStore } = await captureWithSolve(t, FAILED_SOLVE, {
      syncToMount,
    });

    assert.equal(requests, 1, 'the finished result was not asked for again');
    assert.equal(cameraStore.loading, false);
    assert.equal(cameraStore.isLoadingImage, false);
    assert.equal(sync.mock.callCount(), 0);
    assert.equal(toastStore.newMessage, true);
    assert.equal(toastStore.type, 'warning');
  });
}

test('a successful solve syncs the mount to the solved coordinates', async (t) => {
  const { requests, sync, toastStore } = await captureWithSolve(t, SOLVED, { syncToMount: true });

  assert.equal(requests, 1);
  assert.deepEqual(sync.mock.calls[0].arguments, [274.4, 88.27]);
  assert.equal(toastStore.newMessage, false);
});

test('a successful solve leaves the mount alone while sync to mount is off', async (t) => {
  const { cameraStore, sync } = await captureWithSolve(t, SOLVED, { syncToMount: false });

  assert.equal(sync.mock.callCount(), 0);
  assert.deepEqual(cameraStore.plateSolveResult, SOLVED);
});

test('a solution goes with its picture: another one drops it, loading the same one again does not', async (t) => {
  const { cameraStore } = await captureWithSolve(t, SOLVED, { syncToMount: false });
  const imageStore = useImagetStore();
  imageStore.preparedImageFingerprint = 'first';
  cameraStore.plateSolveResult = SOLVED;

  imageStore.imageData = 'blob:first-again';
  imageStore.preparedImageFingerprint = 'first';
  assert.deepEqual(cameraStore.plateSolveResult, SOLVED);

  imageStore.preparedImageFingerprint = 'sequence frame';
  assert.equal(cameraStore.plateSolveResult, null);
});

test('a series takes changed settings from the next picture on, but no empty exposure time', async () => {
  freshPinia();
  apiStore().profileInfo = { SnapShotControlSettings: { Save: false } };
  const cameraStore = useCameraStore();
  const imageStore = useImagetStore();
  imageStore.isImageFetching = true;
  cameraStore.isLooping = true;

  let settings = { exposureTime: 0.01, gain: 100, solve: false };
  const later = [{ exposureTime: 0.02, gain: 200, solve: true }, { exposureTime: '' }];
  const taken = [];
  let ended;
  const end = new Promise((resolve) => (ended = resolve));
  const fakeApi = {
    startCapture: async (exposureTime, gain, solve) => {
      taken.push([exposureTime, gain, solve]);
      if (later.length > 0) settings = { ...settings, ...later.shift() };
      else {
        cameraStore.isLooping = false;
        ended();
      }
      return { Success: true };
    },
    getImageData: async () => {
      imageStore.imageData = `blob:${taken.length}`;
      return { Success: true, Response: { PlateSolveResult: SOLVED } };
    },
  };
  cameraStore.capturePhoto(fakeApi, 0.01, 100, false, { readSettings: () => settings });
  await end;

  assert.deepEqual(taken, [
    [0.01, 100, false],
    [0.02, 200, true],
    [0.02, 200, true],
  ]);
});

test('without a fingerprint every newly loaded picture drops the solution', async (t) => {
  const { cameraStore } = await captureWithSolve(t, SOLVED, { syncToMount: false });
  assert.deepEqual(cameraStore.plateSolveResult, SOLVED);
  useImagetStore().imageData = 'blob:sequence-frame';
  assert.equal(cameraStore.plateSolveResult, null);
});
