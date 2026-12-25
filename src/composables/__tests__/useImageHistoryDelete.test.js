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

// As v3 tells about it: without the Id that deleting needs
const fromV3 = (Filename) => ({ Filename, Date: '2026-12-25T21:30:15Z', fromV3: true });

/** Confirms the deletion of the images; `list` is what the ninaAPI knows. */
async function confirmDelete(t, items, list) {
  const pinia = freshPinia();
  t.mock.method(console, 'error', () => {});
  let reads = 0;
  t.mock.method(apiService, 'imageHistoryAll', async () => {
    reads++;
    return { Success: true, Response: list };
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

test('an image of v3 is deleted by the Id the list has for it, read once', async (t) => {
  const items = [
    { index: 0, stats: { Id: 'x', Filename: 'x.fits' } },
    { index: 1, stats: fromV3('a.fits') },
    { index: 2, stats: fromV3('b.fits') },
  ];
  const { deleted, reads } = await confirmDelete(t, items, [
    { Id: '1', Filename: 'a.fits' },
    { Id: '2', Filename: 'b.fits' },
  ]);
  assert.deepEqual(deleted, [
    ['x', 'x.fits'],
    ['1', 'a.fits'],
    ['2', 'b.fits'],
  ]);
  assert.equal(reads, 1);
});

test('the same name twice: the one at the same place, if it is the same image', async (t) => {
  const Date = '2026-12-25T22:30:16+01:00';
  const list = [
    { Id: '1', Filename: 'a.fits', Filter: 'L', Date },
    { Id: '2', Filename: 'a.fits', Filter: 'Ha', Date },
  ];
  const image = { ...fromV3('a.fits'), Filter: 'Ha' };
  const right = await confirmDelete(t, [{ index: 1, stats: image }], list);
  assert.deepEqual(right.deleted, [['2', 'a.fits']]);
  t.mock.restoreAll();
  const wrong = await confirmDelete(t, [{ index: 0, stats: image }], list);
  assert.deepEqual(wrong.deleted, []);
});

test('nothing is deleted while it is not certain which image it is', async (t) => {
  const twice = [
    { Id: '1', Filename: 'a.fits' },
    { Id: '2', Filename: 'a.fits' },
  ];
  for (const list of [[], twice, [{ Filename: 'a.fits' }], null]) {
    const items = [{ index: 0, stats: fromV3('a.fits') }];
    const { deleted, result, toast } = await confirmDelete(t, items, list);
    assert.deepEqual(deleted, []);
    assert.equal(result.failed.length, 1);
    assert.ok(toast);
    t.mock.restoreAll();
  }
});
