import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useMountStore } = await import('@/store/mountStore');
const { useToastStore } = await import('@/store/toastStore');
const { default: apiService } = await import('@/services/apiService');

/** Syncs once and returns what came of it. */
async function sync(t, answer, { connected = true } = {}) {
  freshPinia();
  apiStore().mountInfo = { Connected: connected };
  t.mock.method(apiService, 'mountAction', async () => answer);
  const mountStore = useMountStore();
  const { success } = await mountStore.syncCoordinates(10, 20);
  const { type, message } = useToastStore();
  return { success, type, message, mountStore };
}

test('a sync the mount has carried out is a success', async (t) => {
  const { success, type, mountStore } = await sync(t, { Success: true, Response: '' });
  assert.deepEqual([success, type], [true, 'success']);
  assert.ok(mountStore.lastSyncTime);
});

test('a refused sync is reported with its reason, not as a success', async (t) => {
  const refusal = apiFailure(409, { Error: 'Mount is parked' });
  const { success, type, message, mountStore } = await sync(t, refusal);
  assert.deepEqual([success, type], [false, 'error']);
  assert.match(message, /Mount is parked/);
  assert.equal(mountStore.lastSyncTime, null);
  assert.equal(mountStore.isSyncCoordinates, false);
});

test('without a mount the button does not stay busy', async (t) => {
  const { success, mountStore } = await sync(t, undefined, { connected: false });
  assert.equal(success, false);
  assert.equal(mountStore.isSyncCoordinates, false);
});
