import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
const { useLocationStore, syncDirection } = await import('@/utils/location');
const { apiStore } = await import('@/store/store');

test('the sync direction follows when PINS is detected after the fields were filled', async () => {
  freshPinia();
  const store = apiStore();
  store.isPINS = false;
  store.profileInfo = {
    AstrometrySettings: { Latitude: 48, Longitude: 11, Elevation: 500 },
    TelescopeSettings: { TelescopeLocationSyncDirection: 'PROMPT' },
  };
  const location = useLocationStore();
  location.followPinsDetection();
  await location.loadFromAstrometrySettings();
  assert.equal(syncDirection.value, 'NOSYNC');

  store.isPINS = true;
  await nextTick();
  assert.equal(syncDirection.value, 'TOTELESCOPE');

  // Later losses of the connection leave what the user picked
  syncDirection.value = 'TOAPPLICATION';
  store.isPINS = false;
  await nextTick();
  store.isPINS = true;
  await nextTick();
  assert.equal(syncDirection.value, 'TOAPPLICATION');
});
