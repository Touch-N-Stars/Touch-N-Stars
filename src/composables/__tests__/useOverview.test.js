import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick, ref } from 'vue';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useOverview } from '@/composables/useOverview';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

test('an entry opened by a link takes the back button, unless it is covered', async (t) => {
  t.mock.method(Capacitor, 'getPlatform', () => 'android');
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    scrollingElement: { scrollTop: 0 },
  };
  t.after(() => delete globalThis.document);

  const available = ref(false);
  const asked = [];
  let overview;
  const { unmount } = mountComposable(() => {
    overview = useOverview(ref(null), {
      twoPanes: () => false,
      covered: (id) => {
        asked.push(id);
        return !available.value;
      },
      initial: 'network',
    });
  });
  // Asked while the caller is still being set up, so the id has to come along
  assert.deepEqual(asked, ['network']);

  await CapacitorApp.notifyListeners('backButton', {});
  assert.equal(overview.opened.value, 'network');

  available.value = true;
  await nextTick();
  await new Promise((resolve) => setImmediate(resolve));
  await CapacitorApp.notifyListeners('backButton', {});
  assert.equal(overview.opened.value, null);
  unmount();
});
