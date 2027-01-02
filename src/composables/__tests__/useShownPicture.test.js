import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick, ref } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useImagetStore } = await import('@/store/imageStore');
const { useShownPicture } = await import('@/composables/useShownPicture');

const A = { index: 0, entry: { HFR: 2.1 }, atMs: 1 };
const B = { index: 1, entry: { HFR: 4.8 }, atMs: 2 };
const settle = () => new Promise((resolve) => setImmediate(resolve));

// Each request waits in `pending` until the test answers it
async function setup(t) {
  freshPinia();
  const pending = [];
  t.mock.method(useImagetStore(), 'getImageByIndex', (index) => {
    return new Promise((resolve) => pending.push({ index, resolve }));
  });
  const picture = ref(A);
  const { result, unmount } = mountComposable(() => useShownPicture(picture));
  t.after(unmount);
  const answer = async (url) => {
    pending.shift().resolve(url);
    await settle();
  };
  await answer('blob:a');
  return { ...result, picture, pending, answer };
}

test('the values change together with the picture, not before', async (t) => {
  const { shown, picture, answer } = await setup(t);
  picture.value = B;
  await nextTick();
  assert.deepEqual([shown.value.url, shown.value.entry.HFR], ['blob:a', 2.1]);
  await answer('blob:b');
  assert.deepEqual([shown.value.url, shown.value.entry.HFR], ['blob:b', 4.8]);
});

test('a picture that does not load keeps the old one with its own values and says so', async (t) => {
  const { shown, failed, reload, picture, answer } = await setup(t);
  picture.value = B;
  await nextTick();
  await answer(null);
  assert.equal(failed.value, true);
  assert.deepEqual([shown.value.url, shown.value.entry.HFR], ['blob:a', 2.1]);

  reload();
  await answer('blob:b');
  assert.equal(failed.value, false);
  assert.equal(shown.value.entry.HFR, 4.8);
});

test('a failed picture is asked for again when the backend is back', async (t) => {
  const { shown, picture, pending, answer } = await setup(t);
  apiStore().isBackendReachable = false;
  picture.value = B;
  await nextTick();
  await answer(null);
  apiStore().isBackendReachable = true;
  await nextTick();
  assert.equal(pending.length, 1);
  await answer('blob:b');
  assert.equal(shown.value.index, 1);
});
