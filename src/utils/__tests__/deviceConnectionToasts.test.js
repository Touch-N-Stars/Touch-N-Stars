// A failed connect is reported by the help at the device (deviceProblemStore), not by the global
// error toast as well. Runs against the real interceptor and the real API methods; only the
// network below them is faked, answering like N.I.N.A.: HTTP 200 with the refusal in the body.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createI18n } from 'vue-i18n';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

installBrowserGlobals();

const { default: axios } = await import('axios');
const { default: apiService } = await import('@/services/apiService');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useToastStore } = await import('@/store/toastStore');
const { useDeviceProblemStore } = await import('@/store/deviceProblemStore');
const { useEquipmentConnection } = await import('@/composables/useEquipmentConnection');
const { connectDevice, connectProfileDevice } = await import('@/utils/deviceConnection');
const { setupErrorHandler } = await import('@/utils/errorHandler');

// One Pinia for the file: core.js keeps the stores it found with the first request.
freshPinia();
setupErrorHandler();
const settings = useSettingsStore();
settings.connection.ip = '10.0.0.5';
settings.connection.port = 5000;
const store = apiStore();
store.apiPort = 1888;
store.isBackendReachable = true;
store.fetchProfilInfos = async () => {};
const toastStore = useToastStore();
const problems = useDeviceProblemStore();

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  missingWarn: false,
  fallbackWarn: false,
  messages: { en: {} },
});
const t = (key) => key;
const refusal = (Error) => ({ Success: false, StatusCode: 400, Error, Response: '' });

// `answers` maps "<path>/<command>" to the body the backend sends; anything else succeeds.
// Returns the toasts shown, the lines logged and the answers, which a test may change.
function setup(test, answers = {}) {
  problems.reset();
  toastStore.newMessage = false;
  const toasts = [];
  const logged = [];
  test.after(
    toastStore.$onAction(({ name, args }) => name === 'showToast' && toasts.push(args[0]))
  );
  for (const method of ['log', 'warn', 'error']) {
    test.mock.method(console, method, (...args) => logged.push(args.join(' ')));
  }
  const previous = axios.defaults.adapter;
  axios.defaults.adapter = async (config) => {
    const key = new URL(config.url).pathname.replace(/^\/(v2\/api\/equipment|api)\//, '');
    const fallback = key.endsWith('/list-devices') || key.endsWith('/rescan') ? [] : 'OK';
    const data = answers[key] ?? { Success: true, StatusCode: 200, Response: fallback };
    return { status: 200, statusText: 'OK', data, headers: {}, config };
  };
  test.after(() => (axios.defaults.adapter = previous));
  return { toasts, logged, answers };
}

const connect = (apiAction, device) =>
  connectDevice(apiAction, device, {
    t,
    refreshDevices: async () => [device],
    confirmMount: async () => true,
  });

const SLOTS = {
  cameraAction: 'camera',
  guideCameraAction: 'guidecamera',
  mountAction: 'mount',
  focusAction: 'focuser',
  filterAction: 'filterwheel',
  rotatorAction: 'rotator',
  switchAction: 'switch',
  weatherAction: 'weather',
  flatdeviceAction: 'flatdevice',
  domeAction: 'dome',
  safetyAction: 'safetymonitor',
  guiderAction: 'guider',
};

test('a failed single connect shows the help of the device and no toast', async (test) => {
  const answers = {};
  for (const path of Object.values(SLOTS)) answers[`${path}/connect`] = refusal(`no ${path}`);
  const { toasts, logged } = setup(test, answers);
  for (const [apiAction, path] of Object.entries(SLOTS)) {
    await assert.rejects(connect(apiAction, { Id: 'X', DisplayName: 'X' }), {
      message: `no ${path}`,
    });
    assert.equal(problems.problemOf(apiAction).detail, `no ${path}`);
    assert.ok(
      logged.some((line) => line.includes('"category":"API"') && line.includes(`no ${path}`)),
      `${path}: the answer of the backend is in the log`
    );
  }
  assert.deepEqual(toasts, []);
});

test('connect all keeps one help per failed device and shows no toast', async (test) => {
  const { toasts, answers } = setup(test, {
    'camera/connect': refusal('camera refused'),
    'focuser/connect': refusal('focuser refused'),
    'camera/info': { Success: true, Response: { Connected: false } },
    'focuser/info': { Success: true, Response: { Connected: false } },
    'flatdevice/info': { Success: true, Response: { Connected: false } },
  });
  store.existingEquipmentList = ['camera', 'focuser', 'flatdevice'].map((apiName) => ({
    apiName,
    id: `${apiName}-1`,
  }));
  const { result, unmount } = mountComposable(useEquipmentConnection, { plugins: [i18n] });
  test.after(unmount);

  await result.connectAll();
  assert.equal(problems.problemOf('cameraAction').detail, 'camera refused');
  assert.equal(problems.problemOf('focusAction').detail, 'focuser refused');
  assert.equal(problems.problemOf('flatdeviceAction'), null);
  assert.deepEqual(toasts, []);

  // The second run works: nothing of the first one is left
  delete answers['camera/connect'];
  delete answers['focuser/connect'];
  await result.connectAll();
  assert.deepEqual(problems.problems, {});
  assert.deepEqual(toasts, []);
  assert.equal(toastStore.newMessage, false);
});

test('devices failing at the same time each keep their own help', async (test) => {
  const { toasts } = setup(test, {
    'camera/connect': refusal('camera refused'),
    'mount/connect': refusal('mount refused'),
  });
  const outcomes = await Promise.allSettled([
    connectProfileDevice('cameraAction'),
    connectProfileDevice('mountAction'),
    connectProfileDevice('focusAction'),
  ]);
  assert.deepEqual(
    outcomes.map(({ status }) => status),
    ['rejected', 'rejected', 'fulfilled']
  );
  assert.equal(problems.problemOf('cameraAction').detail, 'camera refused');
  assert.equal(problems.problemOf('mountAction').detail, 'mount refused');
  assert.deepEqual(Object.keys(problems.problems).sort(), ['cameraAction', 'mountAction']);
  assert.deepEqual(toasts, []);
});

test('an unrelated error during a failing connect keeps its toast', async (test) => {
  const { toasts } = setup(test, {
    'camera/connect': refusal('camera refused'),
    'focuser/disconnect': refusal('focuser is moving'),
  });
  await Promise.allSettled([
    connectProfileDevice('cameraAction'),
    apiService.focusAction('disconnect'),
  ]);
  assert.deepEqual(
    toasts.map(({ message }) => message),
    ['focuser is moving']
  );
});

test('a connect without the help of the device keeps its toast', async (test) => {
  const { toasts } = setup(test, { 'camera/connect': refusal('refused elsewhere') });
  await apiService.cameraAction('connect');
  assert.deepEqual(
    toasts.map(({ message }) => message),
    ['refused elsewhere']
  );
});

test('a failed search for an OFFLINE device is told by the help alone', async (test) => {
  const { toasts } = setup(test, { 'focuser/rescan': refusal('search failed') });
  const offline = { Id: 'F', DisplayName: 'F (OFFLINE)', Category: 'OFFLINE' };
  assert.equal((await connect('focusAction', offline)).status, 'notFound');
  assert.equal(problems.problemOf('focusAction').kind, 'notFound');
  assert.deepEqual(toasts, []);
});

test('PHD2 is only silent when the guider itself already failed', async (test) => {
  const phd2 = { Id: 'PHD2_Single', DisplayName: 'PHD2' };
  const { toasts, answers } = setup(test, {
    'guider/connect': refusal('guider refused'),
    'phd2/connect': refusal('PHD2 does not answer'),
  });
  await assert.rejects(connect('guiderAction', phd2));
  assert.deepEqual(toasts, []);

  delete answers['guider/connect'];
  assert.equal((await connect('guiderAction', phd2)).status, 'connected');
  assert.deepEqual(
    toasts.map(({ message }) => message),
    ['PHD2 does not answer']
  );
});
