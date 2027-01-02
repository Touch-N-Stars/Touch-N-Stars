import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '@/test-helpers/browserEnv.js';

installBrowserGlobals();
const { usePluginStore } = await import('../pluginStore.js');

const isOn = (store, id) => store.plugins.find((plugin) => plugin.id === id)?.enabled;

// What the next start of the app finds: only the persisted part, in a new store.
function restart(store) {
  const kept = JSON.parse(
    JSON.stringify({ plugins: store.plugins, switchedOnOnce: store.switchedOnOnce })
  );
  freshPinia();
  const next = usePluginStore();
  next.$patch(kept);
  return next;
}

test('the file browser is switched on once for a user who has it stored as off', async () => {
  freshPinia();
  const store = usePluginStore();
  store.plugins = [
    { id: 'filebrowser', enabled: false },
    { id: 'aapa', enabled: false },
  ];

  await store.loadAndRegisterPlugins(true);

  assert.equal(isOn(store, 'filebrowser'), true);
  assert.equal(isOn(store, 'aapa'), false, 'other plugins keep their setting');
});

test('switched off afterwards it stays off, also after a restart', async () => {
  freshPinia();
  const store = usePluginStore();
  await store.loadAndRegisterPlugins(true);
  assert.equal(isOn(store, 'filebrowser'), true);

  await store.togglePlugin('filebrowser', false);
  const next = restart(store);
  await next.loadAndRegisterPlugins(true);

  assert.equal(isOn(next, 'filebrowser'), false);
});
