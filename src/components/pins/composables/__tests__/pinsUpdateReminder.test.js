// The check nobody asked for: when it asks the daemon, and what it keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../../test-helpers/browserEnv.js';

installBrowserGlobals();
freshPinia();
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { useSettingsStore } = await import('@/store/settingsStore');
const { apiStore } = await import('@/store/store');
const { availableUpdatePackages, checkUpdatesIfDue, dismissUpdates, updatesAnnounced } =
  await import('../usePinsUpdates.js');

const KEY = 'tns.pins.updates';
const pins = (latestVersion) => ({
  packages: [{ name: 'pins', latestVersion, updateAvailable: true }],
});

test('asks once, keeps the result, and asks again after an app update', async () => {
  useSettingsStore().connection.ip = '10.0.0.25';
  apiStore().currentPinsVersion = '3.3';
  let calls = 0;
  apiPinsService.getPinsUpdatesCheck = async () => (calls++, pins('2'));

  assert.deepEqual(await checkUpdatesIfDue(), { checked: true, appUpdated: false });
  assert.equal((await checkUpdatesIfDue()).checked, false);
  assert.equal(calls, 1);
  assert.equal(updatesAnnounced.value, true);

  dismissUpdates();
  assert.equal(updatesAnnounced.value, false, '"Later" hides the note');
  assert.equal(availableUpdatePackages.value.length, 1, 'the navigation still shows them');

  const record = JSON.parse(localStorage.getItem(KEY));
  localStorage.setItem(KEY, JSON.stringify({ ...record, appVersion: '0.0.1' }));
  apiPinsService.getPinsUpdatesCheck = async () => pins('3');
  assert.deepEqual(await checkUpdatesIfDue(), { checked: true, appUpdated: true });
  assert.equal(updatesAnnounced.value, true, 'a newer update is announced again');
});

test('a rig without internet stays silent and keeps what is known', async () => {
  apiPinsService.getPinsUpdatesCheck = async () => {
    throw new Error('HTTP 502');
  };
  assert.equal((await checkUpdatesIfDue({ force: true })).checked, false);
  assert.equal(availableUpdatePackages.value.length, 1);
});
