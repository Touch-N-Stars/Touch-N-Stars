import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { default: axios } = await import('axios');
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { fetchIndiDriverList, fetchInstalledIndiDrivers, hasIndiCatalogue } =
  await import('@/utils/indiDriverList');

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

// What a plugin with PINS' driver catalogue answers to ?all=true
const CATALOGUE = [
  { Name: 'indi_moonlite_focus', Label: 'MoonLite', Installed: true, Types: ['focuser'] },
  { Name: 'indi_lx200_OnStep', Label: 'OnStep', Installed: true, Types: ['focuser', 'telescope'] },
  { Name: 'indi_gone', Label: 'Gone', Installed: false, Types: ['focuser'] },
  { Name: 'indi_new', Label: 'New', Installed: true, Types: [] },
];

test('fetchIndiDriverList asks a catalogue once and returns it as it is', async (t) => {
  const asked = [];
  t.mock.method(apiPinsService, 'getINDIDeviceList', async (type, options) => {
    asked.push([type, options]);
    return ok(CATALOGUE);
  });
  assert.deepEqual(await fetchIndiDriverList('focuser'), CATALOGUE);
  assert.deepEqual(asked, [['focuser', { all: true }]]);
});

test('fetchInstalledIndiDrivers reads every list of an older plugin', async (t) => {
  mockLists(t, {
    focuser: ok([{ Name: 'indi_moonlite_focus', Label: 'MoonLite' }]),
    camera: ok([{ Name: 'indi_asi_focuser', Label: 'ASI Focuser' }]),
  });
  const { drivers, isCatalogue } = await fetchInstalledIndiDrivers(['focuser', 'camera']);
  assert.equal(isCatalogue, false);
  assert.deepEqual(
    drivers.map((d) => d.Name),
    ['indi_moonlite_focus', 'indi_asi_focuser']
  );
  await assert.rejects(fetchInstalledIndiDrivers(['focuser', 'dome']), /down/);
});

test('fetchInstalledIndiDrivers leaves out what a catalogue calls not installed', async (t) => {
  mockLists(t, { focuser: ok(CATALOGUE) });
  const { drivers, isCatalogue } = await fetchInstalledIndiDrivers(['focuser', 'camera']);
  assert.equal(isCatalogue, true);
  assert.ok(!drivers.some((d) => d.Name === 'indi_gone'));
  assert.equal(drivers.length, 3);
});

test('hasIndiCatalogue is false for an older plugin and when nothing answers', async (t) => {
  mockLists(t, { telescope: ok([{ Name: 'indi_eqmod_telescope', Label: 'EQMod' }]) });
  assert.equal(await hasIndiCatalogue(), false);
  mockLists(t, { telescope: new Error('timeout') });
  assert.equal(await hasIndiCatalogue(), false);
  mockLists(t, { telescope: ok(CATALOGUE) });
  assert.equal(await hasIndiCatalogue(), true);
});

test('the setup check and the rescan stay quiet on an older plugin', async (t) => {
  t.mock.method(axios, 'get', async () => {
    throw new Error('404');
  });
  t.mock.method(axios, 'post', async () => ({ data: { Success: false, StatusCode: 404 } }));
  assert.equal(await apiPinsService.getINDISetup(), null);
  assert.equal(await apiPinsService.rescanINDIDrivers(), false);
});
