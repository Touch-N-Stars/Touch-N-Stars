import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../../test-helpers/browserEnv.js';

installBrowserGlobals();
freshPinia();
const { default: i18n } = await import('@/i18n');
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { sessionNotificationState } = await import('@/services/sessionNotificationService');
const { mountComposable } = await import('@/test-helpers/pollingTestEnv');
const { usePinsNotificationSettings } = await import('../usePinsNotificationSettings.js');

const stored = () => ({
  includeSystem: true,
  temperatureThresholdC: 80,
  diskFreeThresholdGb: 2,
  ntfy: { enabled: false, url: '', minSeverity: 'warning', hasToken: false },
});

function failure(status) {
  const error = new Error(`HTTP ${status}`);
  error.response = { status, data: {} };
  return error;
}

async function loaded(t) {
  t.mock.method(apiPinsService, 'getPinsNotificationSettings', async () => stored());
  const mounted = mountComposable(usePinsNotificationSettings, { plugins: [i18n] });
  t.after(() => mounted.unmount());
  await mounted.result.load();
  return mounted.result;
}

test('only a 404 means that the daemon has no relay', async (t) => {
  const settings = await loaded(t);
  assert.equal(sessionNotificationState.relayAvailable, true);

  apiPinsService.getPinsNotificationSettings.mock.mockImplementation(async () => {
    throw failure(500);
  });
  await settings.load();
  assert.equal(sessionNotificationState.relayAvailable, true);
  assert.match(settings.errorMessage.value, /HTTP 500/);
  assert.equal(settings.rig.value.temperatureThresholdC, 80);

  apiPinsService.getPinsNotificationSettings.mock.mockImplementation(async () => {
    throw failure(404);
  });
  await settings.load();
  assert.equal(sessionNotificationState.relayAvailable, false);
});

test('a failed save keeps the entries and says so', async (t) => {
  const settings = await loaded(t);
  settings.rig.value.ntfy.enabled = true;
  settings.ntfyToken.value = 'secret';
  const answers = [
    async () => {
      throw failure(500);
    },
    // what the global axios client makes of a failed request
    async () => ({ Success: false, StatusCode: 500 }),
  ];
  for (const answer of answers) {
    t.mock.method(apiPinsService, 'updatePinsNotificationSettings', answer);
    await settings.save();
    assert.equal(settings.saved.value, false);
    assert.notEqual(settings.errorMessage.value, '');
    assert.equal(settings.rig.value.ntfy.enabled, true);
    assert.equal(settings.ntfyToken.value, 'secret');
  }
});

test('a test notification is only reported as sent when the daemon took it', async (t) => {
  const settings = await loaded(t);
  const send = t.mock.method(apiPinsService, 'sendPinsTestNotification', async () => {
    throw failure(500);
  });
  await settings.sendTest();
  assert.equal(settings.testSent.value, false);
  assert.match(settings.errorMessage.value, /HTTP 500/);

  send.mock.mockImplementation(async () => ({ Success: false, StatusCode: 500 }));
  await settings.sendTest();
  assert.equal(settings.testSent.value, false);

  send.mock.mockImplementation(async () => ({ delaySeconds: 10, event: null }));
  await settings.sendTest();
  assert.equal(settings.testSent.value, true);
  assert.equal(settings.errorMessage.value, '');
});
