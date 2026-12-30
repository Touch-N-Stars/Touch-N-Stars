import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../../test-helpers/browserEnv.js';

installBrowserGlobals();
window.localStorage = globalThis.localStorage;

const { default: apiPinsService } = await import('@/services/apiPinsService');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { usePinsStore } = await import('@/store/pinsStore');
const { usePinsUpgradeTracker, clearStoredUpgradeTracking } =
  await import('@/components/pins/composables/usePinsUpgradeTracker');
const { useUpgradeRecoveryOnPins } =
  await import('@/components/pins/composables/useUpgradeRecoveryOnPins');
const { setAppBackgrounded } = await import('@/utils/appLifecycle');

const RIG = '10.0.0.1';
const settle = () => new Promise((resolve) => setImmediate(resolve));

// The tracker is an app-wide singleton bound to the pinia it was first created with, so
// both tests share one pinia, as the app does.
freshPinia();
const store = apiStore();
const pins = usePinsStore();
useSettingsStore().connection.ip = RIG;
store.isBackendReachable = true;
setAppBackgrounded(false);
clearStoredUpgradeTracking();

const polled = [];
let jobStatus = 'running';
const originalGetJob = apiPinsService.getPinsDaemonJob;
apiPinsService.getPinsDaemonJob = async (id) => {
  polled.push(id);
  return { jobId: id, status: jobStatus, exitCode: jobStatus === 'success' ? 0 : null };
};
const stop = useUpgradeRecoveryOnPins({ t: (key) => key });

test.after(() => {
  stop();
  usePinsUpgradeTracker().stopUpgradePolling();
  clearStoredUpgradeTracking();
  apiPinsService.getPinsDaemonJob = originalGetJob;
});

test('nothing happens on a rig without a saved upgrade', async () => {
  store.isPINS = true;
  await settle();

  assert.equal(pins.activeOperation, null);
  assert.equal(pins.shouldShowUpgradeOverlay, false);
  assert.deepEqual(polled, []);
  store.isPINS = false;
  await settle();
});

// The app restarted while the rig was upgrading: no run state in the pins store (it is not
// persisted), only the tracker's own saved job for this rig.
test('an upgrade that outlived an app restart is resumed once PINS is detected', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  localStorage.setItem('lastUpgradeJobId', 'job-1');
  localStorage.setItem('lastUpgradeJobHost', RIG);
  assert.equal(pins.shouldShowUpgradeOverlay, false, 'nothing before PINS is known');

  store.isPINS = true;
  await settle();
  assert.equal(pins.activeOperation, 'upgrade');
  assert.equal(pins.terminalStatus, 'Running');
  assert.equal(pins.shouldShowUpgradeOverlay, true, 'the blocking overlay is back');

  t.mock.timers.tick(1);
  await settle();
  await settle();
  assert.deepEqual(polled, ['job-1'], 'the saved job is followed on the daemon');

  jobStatus = 'success';
  t.mock.timers.tick(3000);
  await settle();
  await settle();
  assert.equal(pins.terminalStatus, 'Success', 'and ends with its final result');
});
