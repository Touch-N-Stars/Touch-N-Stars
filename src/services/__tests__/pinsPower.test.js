import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
const { default: axios } = await import('axios');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { default: api } = await import('@/services/apiService');
const { connectProfileDevice } = await import('@/utils/deviceConnection');
const { PowerBlocked } = await import('@/services/pinsPower');
freshPinia();
useSettingsStore().connection.ip = '10.0.0.25';
const store = apiStore();

test('PINS blocks new connections until each active fault is explicitly cleared', async (t) => {
  const commands = [];
  let reading = { underVoltage: true };
  t.mock.method(axios, 'get', async (url, config) => {
    if (url.endsWith('/system/power-status')) {
      assert.equal(config.params.fresh, true);
      return { data: reading };
    }
    commands.push(url);
    return { data: { Success: true } };
  });
  store.isPINS = true;
  await assert.rejects(api.cameraAction('connect?to=abc'), PowerBlocked);
  assert.equal(store.showPowerFault, true);
  reading = null;
  assert.equal((await connectProfileDevice('cameraAction')).powerBlocked, true);
  assert.equal(store.powerUnconfirmed, true);
  reading = { underVoltage: false, usbOverCurrent: true };
  await assert.rejects(api.mountAction('connect'), PowerBlocked);
  reading = { underVoltage: false };
  await assert.rejects(api.mountAction('connect'), PowerBlocked);
  assert.deepEqual(commands, []);
  await api.cameraAction('disconnect');
  reading = { underVoltage: false, usbOverCurrent: false, underVoltageOccurred: true };
  await api.cameraAction('connect');
  assert.equal(store.showPowerFault, false);
  assert.equal(commands.length, 2);
});
test('NINA connects directly without any daemon request', async (t) => {
  store.isPINS = false;
  const get = t.mock.method(axios, 'get', async () => ({ data: { Success: true } }));
  await api.mountAction('connect');
  assert.equal(get.mock.calls.length, 1);
  assert.match(get.mock.calls[0].arguments[0], /mount\/connect$/);
});

test('cancellation during power check prevents a late connect', async (t) => {
  store.isPINS = true;
  const { cancelDeviceConnect } = await import('@/utils/deviceConnection');
  const { promise, resolve } = Promise.withResolvers();
  const started = Promise.withResolvers();
  const commands = [];
  t.mock.method(axios, 'get', async (url) => {
    if (url.endsWith('/system/power-status')) {
      started.resolve();
      return promise;
    }
    commands.push(url);
    return { data: { Success: true } };
  });
  const result = connectProfileDevice('cameraAction');
  await started.promise;
  await cancelDeviceConnect('cameraAction');
  resolve({ data: { underVoltage: false } });
  assert.equal((await result).status, 'cancelled');
  assert.equal(commands.length, 1);
  assert.match(commands[0], /cancel-connect$/);
});
