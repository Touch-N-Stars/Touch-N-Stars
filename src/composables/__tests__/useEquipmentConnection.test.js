import test from 'node:test';
import assert from 'node:assert/strict';
import { createI18n } from 'vue-i18n';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useDeviceProblemStore } = await import('@/store/deviceProblemStore');
const { useToastStore } = await import('@/store/toastStore');
const { useEquipmentConnection } = await import('@/composables/useEquipmentConnection');
const { useConnectAction } = await import('@/composables/useConnectAction');
const { useSimpleSetupChecks } = await import('@/composables/useSimpleSetupChecks');
const { default: apiService } = await import('@/services/apiService');

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  missingWarn: false,
  fallbackWarn: false,
  messages: { en: {} },
});
const DEVICES = {
  CameraSettings: ['camera', 'cameraAction'],
  FocuserSettings: ['focuser', 'focusAction'],
  FlatDeviceSettings: ['flatdevice', 'flatdeviceAction'],
};

let profileCounter = 0;

// A profile with camera, focuser and flat panel. `rig` holds which devices are connected, what a
// connect answers (success unless set) and the commands the app sent.
async function setup(t, composable = useEquipmentConnection) {
  freshPinia();
  const rig = { connected: new Set(), answers: {}, calls: [] };
  const profile = { Id: `connect-all-${++profileCounter}` };
  for (const [section, [name, apiAction]] of Object.entries(DEVICES)) {
    profile[section] = { Id: `${name}-1` };
    t.mock.method(apiService, apiAction, async (action) => {
      if (action === 'info') {
        return { Success: true, Response: { Connected: rig.connected.has(apiAction) } };
      }
      if (action === 'list-devices') return { Success: true, Response: [] };
      rig.calls.push(`${apiAction}:${action}`);
      const answer = await (rig.answers[apiAction] ?? { Success: true });
      if (answer instanceof Error) throw answer;
      if (answer.Success) rig.connected.add(apiAction);
      return answer;
    });
  }
  t.mock.method(apiService, 'profileAction', async () => ({
    Success: true,
    Response: { ...profile },
  }));
  const store = apiStore();
  store.clearAllStates();
  await store.fetchProfilInfos();
  store.isBackendReachable = true;
  const { result, unmount } = mountComposable(composable, { plugins: [i18n] });
  t.after(unmount);
  return { store, rig, profile, result, problems: useDeviceProblemStore() };
}

const failedNames = (result) => result.problemDevices.value.map((device) => device.apiName);

test('connect all records every device that failed and still connects the others', async (t) => {
  const { rig, result } = await setup(t);
  rig.answers.cameraAction = apiFailure(400, { Error: 'camera' });
  // Not how a request fails, but a bug in one answer must not stop the devices after it either.
  rig.answers.focusAction = new Error('broken answer');
  await result.connectAll();
  assert.deepEqual(failedNames(result), ['camera', 'focuser']);
  assert.ok(rig.connected.has('flatdeviceAction'));
  assert.equal(result.isConnecting.value, false);
});

test('connect all leaves connected devices alone', async (t) => {
  const { rig, result } = await setup(t);
  // The store has not heard of it yet; the backend knows.
  rig.connected.add('cameraAction');
  await result.connectAll();
  assert.ok(!rig.calls.includes('cameraAction:connect'));
  assert.equal(rig.connected.size, 3);
});

test('a second run clears the error of the device that connects now', async (t) => {
  const { rig, result } = await setup(t);
  rig.answers.cameraAction = apiFailure(400, { Error: 'camera' });
  await result.connectAll();
  assert.deepEqual(failedNames(result), ['camera']);
  delete rig.answers.cameraAction;
  rig.calls.length = 0;
  await result.connectAll();
  assert.deepEqual(failedNames(result), []);
  assert.deepEqual(rig.calls, ['cameraAction:connect']);
});

test('connect all stops when the profile changes meanwhile', async (t) => {
  const { store, rig, profile, result } = await setup(t);
  let finish;
  rig.answers.cameraAction = new Promise((resolve) => (finish = resolve));
  const running = result.connectAll();
  while (!rig.calls.length) await new Promise((resolve) => setImmediate(resolve));
  profile.Id = `${profile.Id}-other`;
  await store.fetchProfilInfos();
  finish({ Success: true });
  await running;
  assert.deepEqual(rig.calls, ['cameraAction:connect']);
});

test('retryDevice does not touch a device that is connected after all', async (t) => {
  const { rig, result, problems } = await setup(t);
  rig.answers.cameraAction = apiFailure(400, { Error: 'camera' });
  await result.retryDevice('camera');
  assert.ok(problems.problemOf('cameraAction'));
  rig.connected.add('cameraAction');
  rig.calls.length = 0;
  await result.retryDevice('camera');
  assert.deepEqual(rig.calls, []);
  assert.equal(problems.problemOf('cameraAction'), null);
});

test('the connect action offers the setup only for a loaded profile without devices', async (t) => {
  const { store, result } = await setup(t, useConnectAction);
  assert.equal(result.value.label, 'components.simpleMode.rig.connectAll');

  store.existingEquipmentList = [];
  store.profileStatus = 'loading';
  // The button keeps its place and text; the loading note with its spinner stands in the step
  assert.equal(result.value.label, 'components.simpleMode.rig.connectAll');
  assert.equal(result.value.disabled, true);
  assert.ok(!result.value.busy && !result.value.run);

  store.profileStatus = 'error';
  assert.equal(result.value.label, 'components.deviceProfile.loadAgain');

  store.profileStatus = 'ready';
  assert.equal(result.value.label, 'components.simpleMode.rig.openWizard');
});

test('a missing location is only reported for a loaded profile', async (t) => {
  const { store, result } = await setup(t, useSimpleSetupChecks);
  store.profileInfo = { ...store.profileInfo, AstrometrySettings: { Latitude: 0, Longitude: 0 } };
  store.profileStatus = 'loading';
  assert.equal(result.locationMissing.value, false);
  store.profileStatus = 'ready';
  assert.equal(result.locationMissing.value, true);
});

test('disconnect all asks first and leaves the devices alone when declined', async (t) => {
  const { rig, result } = await setup(t);
  let confirmed = false;
  t.mock.method(useToastStore(), 'showConfirmation', async () => confirmed);
  await result.disconnectAll();
  assert.deepEqual(rig.calls, []);
  confirmed = true;
  await result.disconnectAll();
  assert.deepEqual(rig.calls, [
    'cameraAction:disconnect',
    'focusAction:disconnect',
    'flatdeviceAction:disconnect',
  ]);
});
