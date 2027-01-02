import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const { useMountStore } = await import('@/store/mountStore');
const { useSequenceStore } = await import('@/store/sequenceStore');
const { useSlewStop, STRAY_TAP_MS, JOG_SETTLE_MS } = await import('@/composables/useSlewStop');
const { default: apiService } = await import('@/services/apiService');

function setup(t, { sequenceRunning = false, stopAnswer, sequenceAnswer } = {}) {
  freshPinia();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const store = apiStore();
  const sequenceStore = useSequenceStore();
  store.mountInfo = { Connected: true, Slewing: true, AtPark: false };
  sequenceStore.sequenceRunning = sequenceRunning;
  const calls = [];
  t.mock.method(apiService, 'sequenceAction', (action) => {
    calls.push(`sequence ${action}`);
    return Promise.resolve(sequenceAnswer ?? { Success: true });
  });
  t.mock.method(apiService, 'slewStop', () => {
    calls.push('slew stop');
    return Promise.resolve(stopAnswer ?? { Success: true });
  });
  t.mock.method(sequenceStore, 'getSequenceInfo', async () => {});
  const refresh = t.mock.method(store, 'refreshDeviceInfo', async () => {});
  const toasts = t.mock.method(useToastStore(), 'showToast', () => {});
  const { result, unmount } = mountComposable(() => useSlewStop(), { plugins: [i18n] });
  t.after(unmount);
  return { ...result, store, sequenceStore, mountStore: useMountStore(), calls, refresh, toasts };
}

test('is there only while the mount slews', async (t) => {
  const { visible, store } = setup(t);
  assert.equal(visible.value, true);
  store.mountInfo = { Connected: true, Slewing: false };
  assert.equal(visible.value, false);
});

test('without a sequence only the slew is stopped', async (t) => {
  const { stop, calls, refresh } = setup(t);
  t.mock.timers.tick(STRAY_TAP_MS);
  assert.equal(await stop(), true);
  assert.deepEqual(calls, ['slew stop']);
  assert.deepEqual(refresh.mock.calls[0].arguments, ['mount']);
});

test('a running sequence is stopped first, without holding up the slew stop', async (t) => {
  const { stop, calls, sequenceStore, stopping } = setup(t, { sequenceRunning: true });
  t.mock.timers.tick(STRAY_TAP_MS);
  const done = stop();
  assert.deepEqual(calls, ['sequence stop', 'slew stop']);
  assert.equal(stopping.value, true);
  await done;
  assert.equal(sequenceStore.sequenceRunning, false);
  assert.equal(stopping.value, false);
});

test('both failures stay on screen and the sequence still counts as running', async (t) => {
  const { stop, toasts, sequenceStore } = setup(t, {
    sequenceRunning: true,
    stopAnswer: apiFailure(500, { Error: 'mount says no' }),
    sequenceAnswer: apiFailure(500, { Error: 'sequence says no' }),
  });
  t.mock.timers.tick(STRAY_TAP_MS);
  await stop();
  const shown = toasts.mock.calls.map(({ arguments: [toast] }) => toast);
  assert.deepEqual(shown.map((toast) => toast.message).sort(), [
    'mount says no',
    'sequence says no',
  ]);
  assert.ok(shown.every((toast) => toast.autoClose === false));
  assert.equal(sequenceStore.sequenceRunning, true);
});

test('a tap that was already on its way when the button appeared does nothing', async (t) => {
  const { stop, calls } = setup(t, { sequenceRunning: true });
  t.mock.timers.tick(STRAY_TAP_MS - 1);
  assert.equal(await stop(), false);
  assert.deepEqual(calls, []);
});

test('stays away while a direction button is held, but not when the mount keeps moving', async (t) => {
  const { visible, mountStore } = setup(t);
  mountStore.lastDirection = 'north';
  await nextTick();
  assert.equal(visible.value, false);
  mountStore.lastDirection = '';
  await nextTick();
  t.mock.timers.tick(JOG_SETTLE_MS - 1);
  assert.equal(visible.value, false);
  t.mock.timers.tick(1);
  assert.equal(visible.value, true);
});
