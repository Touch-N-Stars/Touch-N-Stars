import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { default: axios } = await import('axios');
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { fetchIndiDriverList } = await import('@/utils/indiDriverList');

freshPinia();

const ok = (drivers) => ({ Success: true, Response: drivers });

function mockLists(t, byType) {
  t.mock.method(apiPinsService, 'getINDIDeviceList', async (type) => {
    const entry = byType[type];
    if (entry instanceof Error) throw entry;
    return entry ?? { Success: false, StatusCode: 500, Error: 'down' };
  });
}

test('getINDIDeviceList gives up after a timeout instead of blocking the dropdown', async (t) => {
  let config;
  t.mock.method(axios, 'get', async (url, cfg) => {
    config = cfg;
    return { data: ok([]) };
  });
  await apiPinsService.getINDIDeviceList('focuser');
  assert.ok(config?.timeout > 0, 'request carries a timeout');
});

test('fetchIndiDriverList merges the shared drivers of the other lists', async (t) => {
  mockLists(t, {
    focuser: ok([{ Name: 'indi_moonlite_focus', Label: 'MoonLite' }]),
    switches: ok([{ Name: 'indi_pegasus_upb', Label: 'Pegasus UPB' }]),
    telescope: ok([{ Name: 'indi_lx200_OnStep', Label: 'LX200 OnStep' }]),
  });
  const names = (await fetchIndiDriverList('focuser')).map((d) => d.Name);
  assert.deepEqual(names, ['indi_moonlite_focus', 'indi_pegasus_upb', 'indi_lx200_OnStep']);
});

test('fetchIndiDriverList keeps the own list when another list fails or times out', async (t) => {
  mockLists(t, {
    focuser: ok([{ Name: 'indi_moonlite_focus', Label: 'MoonLite' }]),
    // A timed-out request resolves as an error envelope (global interceptor) or rejects
    switches: { Success: false, StatusCode: 408, Error: 'timeout' },
    telescope: new Error('timeout of 10000ms exceeded'),
  });
  const names = (await fetchIndiDriverList('focuser')).map((d) => d.Name);
  assert.deepEqual(names, ['indi_moonlite_focus']);
});

test('fetchIndiDriverList throws when the own list fails', async (t) => {
  mockLists(t, { switches: ok([{ Name: 'indi_pegasus_upb', Label: 'Pegasus UPB' }]) });
  await assert.rejects(fetchIndiDriverList('focuser'), /down/);
});
