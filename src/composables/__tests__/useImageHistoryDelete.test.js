import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { createSSRApp } = await import('vue');
const { renderToString } = await import('vue/server-renderer');
const { default: i18n } = await import('@/i18n');
const { default: apiService } = await import('@/services/apiService');
const { useToastStore } = await import('@/store/toastStore');
const { useImageHistoryDelete } = await import('@/composables/useImageHistoryDelete');

// As v3 lists it
const fromV3 = (Id, Filename) => ({ Id, Filename, Date: '2026-12-25T21:30:15Z', fromV3: true });

/** Confirms the deletion of the images. */
async function confirmDelete(t, items) {
  const pinia = freshPinia();
  t.mock.method(console, 'error', () => {});
  let reads = 0;
  t.mock.method(apiService, 'imageHistoryAll', async () => {
    reads++;
    return { Success: true, Response: [] };
  });
  const deleted = [];
  t.mock.method(apiService, 'deleteHistoryImage', async (id, filename) => {
    deleted.push([id, filename]);
    return { Success: true };
  });
  let flow = null;
  const Page = { setup: () => ((flow = useImageHistoryDelete()), () => null) };
  await renderToString(createSSRApp(Page).use(pinia).use(i18n));
  flow.request(items);
  const result = await flow.confirm();
  return { deleted, reads, result, toast: useToastStore().message };
}

test('every image is deleted by its own Id, the list is not read for it', async (t) => {
  const items = [
    { index: 0, stats: { Id: 'x', Filename: 'x.fits' } },
    { index: 1, stats: fromV3('s1-2', 'a.fits') },
    // The same name twice
    { index: 2, stats: fromV3('s1-3', 'a.fits') },
  ];
  const { deleted, reads, result } = await confirmDelete(t, items);
  assert.deepEqual(deleted, [
    ['x', 'x.fits'],
    ['s1-2', 'a.fits'],
    ['s1-3', 'a.fits'],
  ]);
  assert.equal(result.failed.length, 0);
  assert.equal(reads, 0);
});

test('an image without an Id cannot be chosen', async (t) => {
  const { deleted } = await confirmDelete(t, [{ index: 0, stats: { Filename: 'a.fits' } }]);
  assert.deepEqual(deleted, []);
});
