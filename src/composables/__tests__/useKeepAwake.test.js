import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick, ref } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

installBrowserGlobals();

// The browser side of the plugin: a wake lock is held or not
let held = 0;
Object.defineProperty(globalThis.navigator, 'wakeLock', {
  configurable: true,
  value: {
    request: async () => {
      held += 1;
      return { release: async () => (held -= 1) };
    },
  },
});

const { useSettingsStore } = await import('@/store/settingsStore');
const { useKeepAwake, useKeepAwakeAfter, useKeepAwakeWhile } =
  await import('@/composables/useKeepAwake');

const settle = async () => {
  await nextTick();
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

async function setup(t, { enabled = false } = {}) {
  freshPinia();
  const settings = useSettingsStore();
  settings.keepAwakeEnabled = enabled;
  const app = mountComposable(() => useKeepAwake());
  t.after(async () => {
    settings.keepAwakeEnabled = false;
    await settle();
    app.unmount();
    assert.equal(held, 0, 'nothing is left behind');
  });
  await settle();
  return settings;
}

test('the setting works from the start and at every switch', async (t) => {
  const settings = await setup(t, { enabled: true });
  assert.equal(held, 1);
  settings.setKeepAwakeEnabled(false);
  await settle();
  assert.equal(held, 0);
  settings.setKeepAwakeEnabled(true);
  await settle();
  assert.equal(held, 1);
});

test('a page keeps the screen on while it asks for it, and lets go when it is left', async (t) => {
  await setup(t);
  assert.equal(held, 0);
  const running = ref(true);
  const page = mountComposable(() => useKeepAwakeWhile(running));
  await settle();
  assert.equal(held, 1);
  running.value = false;
  await settle();
  assert.equal(held, 0);
  running.value = true;
  await settle();
  page.unmount();
  await settle();
  assert.equal(held, 0);
});

test('a finished request does not switch off what the user has set', async (t) => {
  await setup(t, { enabled: true });
  const page = mountComposable(() => useKeepAwakeWhile(true));
  await settle();
  page.unmount();
  await settle();
  assert.equal(held, 1);
});

test('each move starts the time anew', async (t) => {
  await setup(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { result: moved, unmount } = mountComposable(() => useKeepAwakeAfter(1000));
  t.after(unmount);
  moved();
  await settle();
  assert.equal(held, 1);
  t.mock.timers.tick(900);
  moved();
  t.mock.timers.tick(900);
  await settle();
  assert.equal(held, 1);
  t.mock.timers.tick(100);
  await settle();
  assert.equal(held, 0);
});
