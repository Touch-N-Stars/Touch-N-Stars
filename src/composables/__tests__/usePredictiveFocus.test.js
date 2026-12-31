import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import {
  advanceIntervals,
  mountComposable,
  setBackgrounded,
} from '../../test-helpers/pollingTestEnv.js';
import { apiFailure, apiNetworkFailure } from '../../test-helpers/apiFailure.js';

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
  const lastGood = result.status.value;
  reply = apiFailure(500);
  await tick();
  assert.equal(result.status.value, lastGood);
  assert.equal(result.refreshFailed.value, true);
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
  assert.equal(result.status.value.State, 'learning');
  pending.resolve(apiFailure(500));
  await advanceIntervals(t, 3000, 2);
  assert.equal(result.loading.value, false);
  assert.equal(result.status.value.State, 'learning');
  assert.equal(result.refreshFailed.value, true);

  reply = apiFailure(404);
  await advanceIntervals(t, 3000, 2);
  assert.equal(result.available.value, false);
  assert.equal(result.status.value, null);
  assert.equal(result.refreshFailed.value, false);
  const count = fetch.mock.callCount();
  await advanceIntervals(t, 3000, 15);
  assert.equal(fetch.mock.callCount(), count);

  store.isTnsPluginConnected = false;
  tab.value = 'showFocus';
  reply = { Success: true, Installed: true, Response: { State: 'waiting' } };
  store.isTnsPluginConnected = true;
  await advanceIntervals(t, 3000, 2);
  assert.equal(result.available.value, true);
  assert.equal(result.status.value.State, 'waiting');
  assert.equal(fetch.mock.callCount(), count + 1);
});

function activeTab(t) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const store = apiStore();
  store.isTnsPluginConnected = true;
  const tab = ref('predictive');
  const first = { State: 'learning', Prediction: 31002, History: [{ Error: -1 }] };
  let reply = { Success: true, Installed: true, Response: first };
  const fetch = t.mock.method(apiService, 'predictiveFocusStatus', async () => reply);
  const { result, unmount } = mountComposable(() => usePredictiveFocus(tab));
  t.after(() => unmount());
  return {
    result,
    store,
    tab,
    first,
    fetch,
    async poll(next) {
      reply = next;
      await advanceIntervals(t, 3000, 2);
    },
  };
}

test('retains the snapshot through timeouts, 500s and 499s until a successful refresh', async (t) => {
  const { result, first, poll } = activeTab(t);
  await poll(apiFailure(499));
  assert.equal(result.status.value, first);
  assert.equal(result.refreshFailed.value, false);
  for (const failure of [apiNetworkFailure('timeout'), apiFailure(500), apiFailure(499)]) {
    await poll(failure);
    assert.equal(result.status.value, first);
    assert.equal(result.refreshFailed.value, true);
    assert.equal(result.available.value, true);
  }

  const next = { State: 'learning', Prediction: 31010 };
  await poll({ Success: true, Installed: true, Response: next });
  assert.equal(result.status.value, next);
  assert.equal(result.refreshFailed.value, false);

  await poll({ Success: true, Installed: false });
  assert.equal(result.available.value, false);
  assert.equal(result.status.value, null);
});

test('keeps the active tab across a disconnect and ignores the old in-flight response', async (t) => {
  const { result, store, tab, first, fetch, poll } = activeTab(t);
  const pending = Promise.withResolvers();
  await poll(pending.promise);
  store.isTnsPluginConnected = false;
  const count = fetch.mock.callCount();
  await advanceIntervals(t, 3000, 2);
  assert.equal(fetch.mock.callCount(), count);
  assert.equal(result.available.value, true);
  assert.equal(result.status.value, first);
  store.isTnsPluginConnected = true;
  pending.resolve(apiFailure(404));
  const next = { State: 'learning', Prediction: 31020 };
  await poll({ Success: true, Installed: true, Response: next });
  assert.equal(tab.value, 'predictive');
  assert.equal(result.available.value, true);
  assert.equal(result.status.value, next);
  assert.equal(result.refreshFailed.value, false);
});

test('drops cached results and errors immediately on a profile change', async (t) => {
  const { result, store, poll } = activeTab(t);
  await poll(apiFailure(500));
  store.profileInfo.Id = 'different-profile';
  assert.equal(result.available.value, false);
  assert.equal(result.status.value, null);
  assert.equal(result.refreshFailed.value, false);
});
