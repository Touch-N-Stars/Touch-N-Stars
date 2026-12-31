import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import {
  advanceIntervals,
  mountComposable,
  setBackgrounded,
} from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();
const { apiStore } = await import('@/store/store');
const { default: apiService } = await import('@/services/apiService');
const { usePredictiveFocus, focusErrors } = await import('@/composables/usePredictiveFocus');
freshPinia();

test('compares only paired predictions and keeps zero error', () => {
  assert.deepEqual(focusErrors([{ Error: null }]), {
    count: 0,
    paired: 0,
    mean: null,
    thermal: null,
    direct: null,
  });
  assert.deepEqual(
    focusErrors([
      { Position: 10, Error: -6, Direct: 13 },
      { Position: 20, Error: 0, Direct: 20 },
      { Position: 30, Error: 9, Direct: null },
    ]),
    { count: 3, mean: 5, paired: 2, thermal: 3, direct: 1.5 }
  );
});

test('probes once, pauses off-tab and in background, discards late results across instances', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const store = apiStore();
  store.isTnsPluginConnected = true;
  const tab = ref('showFocus');
  let reply = { Success: true, Installed: true, Response: { State: 'learning' } };
  const fetch = t.mock.method(apiService, 'predictiveFocusStatus', async () => reply);
  const { result, unmount } = mountComposable(() => usePredictiveFocus(tab));
  t.after(() => unmount());
  const tick = () => advanceIntervals(t, 3000, 2);
  await tick();
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(result.available.value, true);
  tab.value = 'predictive';
  await setBackgrounded(true);
  await tick();
  assert.equal(fetch.mock.callCount(), 1);
  await setBackgrounded(false);
  reply = apiFailure(500);
  await tick();
  assert.equal(result.status.value, null);
  assert.equal(result.available.value, true);
  const pending = Promise.withResolvers();
  reply = pending.promise;
  await tick();
  store.connectionEpoch++;
  pending.resolve({ Success: true, Installed: true, Response: { State: 'learning' } });
  reply = { Success: true, Installed: false };
  await tick();
  assert.equal(result.available.value, false);
  assert.equal(result.status.value, null);
});

test('discovers a late plugin, distinguishes loading from failure and stops on a missing route', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const store = apiStore();
  store.isTnsPluginConnected = true;
  const tab = ref('showFocus');
  let reply = { Success: true, Installed: false };
  const fetch = t.mock.method(apiService, 'predictiveFocusStatus', async () => reply);
  const { result, unmount } = mountComposable(() => usePredictiveFocus(tab));
  t.after(() => unmount());
  await advanceIntervals(t, 3000, 2);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(result.available.value, false);
  reply = { Success: true, Installed: true, Response: { State: 'learning' } };
  await advanceIntervals(t, 3000, 10);
  assert.equal(result.available.value, true);

  const pending = Promise.withResolvers();
  reply = pending.promise;
  tab.value = 'predictive';
  await advanceIntervals(t, 3000);
  assert.equal(result.loading.value, true);
  pending.resolve(apiFailure(500));
  await advanceIntervals(t, 3000, 2);
  assert.equal(result.loading.value, false);
  assert.equal(result.status.value, null);

  reply = apiFailure(404);
  await advanceIntervals(t, 3000, 2);
  assert.equal(result.available.value, false);
  const count = fetch.mock.callCount();
  await advanceIntervals(t, 3000, 15);
  assert.equal(fetch.mock.callCount(), count);
});
