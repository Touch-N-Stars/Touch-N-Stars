import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const { useFlatCover } = await import('@/composables/useFlatCover');
const { default: apiService } = await import('@/services/apiService');

function setup(t, answer = { Success: true }) {
  freshPinia();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rig = { info: { Connected: true, SupportsOpenClose: true, CoverState: 'Closed' } };
  t.mock.method(apiService, 'flatdeviceAction', async () => ({
    Success: true,
    Response: { ...rig.info },
  }));
  const sent = t.mock.method(apiService, 'flatdeviceSetCover', async () => answer);
  const toasts = t.mock.method(useToastStore(), 'showToast', () => {});
  const store = apiStore();
  store.clearAllStates();
  store.isFlatdeviceConnected = true;
  store.flatdeviceInfo = { ...rig.info };
  const { result, unmount } = mountComposable(() => useFlatCover());
  t.after(unmount);
  const advance = async (times) => {
    for (let i = 0; i < times; i++) {
      await settle();
      t.mock.timers.tick(1000);
      await settle();
    }
  };
  return { rig, store, sent, toasts, cover: result, advance };
}

test('opening stays pending until the cover is open, and takes no second command', async (t) => {
  const { rig, sent, cover, advance } = setup(t);
  const done = cover.move('open');
  await cover.move('close');
  await advance(3);
  assert.equal(cover.pending.value, 'open');
  assert.deepEqual(sent.mock.calls[0].arguments, [false]);
  assert.equal(sent.mock.callCount(), 1);
  rig.info.CoverState = 'Open';
  await advance(2);
  await done;
  assert.equal(cover.pending.value, null);
  assert.equal(cover.unanswered.value, null);
});

test('a cover that never gets there is said so, until it does', async (t) => {
  const { rig, store, cover, advance } = setup(t);
  const done = cover.move('open');
  await advance(65);
  await done;
  assert.equal(cover.unanswered.value, 'open');
  rig.info.CoverState = 'Open';
  await store.refreshDeviceInfo('flatdevice');
  await settle();
  assert.equal(cover.unanswered.value, null);
});

test('a refused command is reported and leaves nothing pending', async (t) => {
  const { toasts, cover } = setup(t, apiFailure(409, { Error: 'not connected' }));
  await cover.move('open');
  assert.equal(toasts.mock.callCount(), 1);
  assert.equal(cover.pending.value, null);
});
