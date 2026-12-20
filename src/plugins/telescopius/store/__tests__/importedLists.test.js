import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '@/test-helpers/browserEnv.js';

installBrowserGlobals();
const { default: apiService } = await import('@/services/apiService');
const { apiFailure, apiNetworkFailure } = await import('@/test-helpers/apiFailure');
const { useTelescopisStore } = await import('../telescopiusStore.js');

freshPinia();
const store = useTelescopisStore();
const key = 'telescopius_imported_lists';
const first = { id: 'csv-1', objects: [] };
const second = { id: 'csv-2', objects: [] };

test('both CSV imports survive reloading the saved lists', async (t) => {
  store.$reset();
  let saved;
  t.mock.method(apiService, 'createSetting', async ({ Key, Value }) => {
    assert.equal(Key, key);
    if (saved) return apiFailure(409);
    saved = Value;
    return { Success: true };
  });
  t.mock.method(apiService, 'updateSetting', async (name, value) => {
    assert.equal(name, key);
    saved = value;
    return { Success: true };
  });
  t.mock.method(apiService, 'getSetting', async () => ({ Response: { Value: saved } }));

  await store.addImportedList(first);
  store.$reset(); // Simulate an empty local cache with an existing server list.
  await store.addImportedList(second);
  store.$reset();
  await store.loadImportedLists();
  assert.deepEqual(store.importedLists, [first, second]);
});

test('failed CSV imports report failure and restore the previous lists', async (t) => {
  store.importedLists = [first];
  const create = t.mock.method(apiService, 'createSetting', async () => apiNetworkFailure());
  const read = t.mock.method(apiService, 'getSetting', async () => apiFailure(500));
  const update = t.mock.method(apiService, 'updateSetting', async () => apiFailure(500));
  await assert.rejects(store.addImportedList(second));
  assert.equal(update.mock.callCount(), 0);
  assert.deepEqual(store.importedLists, [first]);

  create.mock.mockImplementation(async () => apiFailure(409));
  await assert.rejects(store.addImportedList(second));
  assert.equal(update.mock.callCount(), 0);
  assert.deepEqual(store.importedLists, [first]);

  read.mock.mockImplementation(async () => ({
    Response: { Value: JSON.stringify({ lists: [first] }) },
  }));
  await assert.rejects(store.addImportedList(second));
  assert.equal(update.mock.callCount(), 1);
  assert.deepEqual(store.importedLists, [first]);
});
