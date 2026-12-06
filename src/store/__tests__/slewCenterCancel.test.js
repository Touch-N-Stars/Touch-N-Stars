import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useFramingStore } = await import('@/store/framingStore');
const { useDialogStore } = await import('@/store/dialogStore');
const { default: apiService } = await import('@/services/apiService');

const PLATE_SOLVE = 'NINA.WPF.Base.ViewModel.PlateSolvingStatusVM';

// mountAfterStop: what /equipment/mount/info reports after the abort
function setup(t, mountAfterStop) {
  freshPinia();
  const store = apiStore();
  const framingStore = useFramingStore();
  const calls = { slewStop: 0, tracking: [] };
  t.mock.method(apiService, 'slewStop', async () => {
    calls.slewStop += 1;
    return { Success: true };
  });
  t.mock.method(apiService, 'mountAction', async () => ({ Response: mountAfterStop }));
  t.mock.method(apiService, 'setTrackingMode', async (mode) => {
    calls.tracking.push(mode);
    return { Success: true };
  });
  return { store, framingStore, calls };
}

test('cancelling a centering brings back tracking the INDI abort ended', async (t) => {
  const { store, framingStore, calls } = setup(t, { Connected: true, TrackingEnabled: false });
  store.mountInfo = {
    Connected: true,
    Slewing: false,
    TrackingEnabled: true,
    TrackingMode: 'Lunar',
  };
  framingStore.isSlewingAndCentering = true;

  await framingStore.cancelSlewAndCenter();

  assert.equal(calls.slewStop, 1);
  assert.deepEqual(calls.tracking, [1]);
  assert.equal(framingStore.isSlewingAndCentering, false);
  assert.equal(framingStore.slewCancelled, true);
});

test('cancelling leaves tracking alone when the mount kept tracking', async (t) => {
  const { store, framingStore, calls } = setup(t, { Connected: true, TrackingEnabled: true });
  store.mountInfo = {
    Connected: true,
    Slewing: false,
    TrackingEnabled: true,
    TrackingMode: 'Sidereal',
  };

  await framingStore.cancelSlewAndCenter();

  assert.deepEqual(calls.tracking, []);
});

test('cancelling does not switch tracking on when it was off', async (t) => {
  const { store, framingStore, calls } = setup(t, { Connected: true, TrackingEnabled: false });
  store.mountInfo = { Connected: true, Slewing: false, TrackingEnabled: false };

  await framingStore.cancelSlewAndCenter();

  assert.equal(calls.slewStop, 1);
  assert.equal(apiService.mountAction.mock.callCount(), 0);
  assert.deepEqual(calls.tracking, []);
});

test('closing the plate solving dialog cancels a centering started from the app', async (t) => {
  const { store, framingStore, calls } = setup(t, { Connected: true, TrackingEnabled: false });
  const dialogStore = useDialogStore();
  t.mock.method(dialogStore, 'clickButton', async () => ({ Success: true }));
  store.isPINS = true;
  store.mountInfo = { Connected: true, Slewing: false, TrackingEnabled: false };
  framingStore.isSlewingAndCentering = true;
  dialogStore.dialogs = [{ ContentType: PLATE_SOLVE, Title: 'Plate Solving' }];

  await dialogStore.closePlateSolvingDialog();

  assert.equal(calls.slewStop, 1);
  assert.equal(framingStore.isSlewingAndCentering, false);
});

test('a cleared plate solving dialog does not abort the mount', async (t) => {
  const { framingStore, calls } = setup(t, {});
  const dialogStore = useDialogStore();
  framingStore.isSlewingAndCentering = true;
  dialogStore.dialogs = [{ ContentType: PLATE_SOLVE, Title: 'Plate Solving' }];

  dialogStore.handleClearDialog(PLATE_SOLVE);

  assert.equal(calls.slewStop, 0);
  assert.equal(dialogStore.dialogs.length, 0);
});
