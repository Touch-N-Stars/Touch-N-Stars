import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from 'vue';
import { setActivePinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
// The persistence plugin writes to window.localStorage
window.localStorage = globalThis.localStorage;

const { usePinsStore } = await import('@/store/pinsStore');
const { usePluginStore } = await import('@/store/pluginStore');
const { useStorageStore } = await import('@/store/storageStore');
const { useShortcutsStore } = await import('@/plugins/sequence-shortcuts/store/shortcutsStore');
const { useObservationPlanerStore } =
  await import('@/plugins/observationplaner/store/observationPlanerStore');

// A pinia with the persistence plugin as main.js sets it up. Pinia only runs plugins
// once it is installed in an app.
function persistedPinia() {
  const pinia = freshPinia();
  pinia.use(piniaPluginPersistedstate);
  createApp({}).use(pinia);
  setActivePinia(pinia);
  return pinia;
}

function stored(key) {
  return JSON.parse(localStorage.getItem(key));
}

// pinia-plugin-persistedstate v4 stores under the store id. The users' values have
// always lived there, so these keys must not change.
const CASES = [
  {
    name: 'pins',
    useStore: usePinsStore,
    key: 'pins',
    kept: ['timeSyncEnabled', 'timeSyncChosen', 'suppressTimeWarning'],
  },
  {
    name: 'plugin store',
    useStore: usePluginStore,
    key: 'pluginStore',
    kept: ['plugins', 'switchedOnOnce'],
  },
  {
    name: 'USB drives',
    useStore: useStorageStore,
    key: 'storageStore',
    kept: ['dismissedId'],
  },
  {
    name: 'sequence shortcuts',
    useStore: useShortcutsStore,
    key: 'shortcuts',
    kept: ['shortcuts'],
  },
  {
    name: 'observation planer',
    useStore: useObservationPlanerStore,
    key: 'observationPlanerStore',
    kept: [
      'q',
      'typeFilter',
      'sectorFilter',
      'sortMode',
      'limit',
      'sampleMinutes',
      'onlyAboveHorizon',
      'useNinaCache',
      'lazyPreviews',
    ],
  },
];

for (const { name, useStore, key, kept } of CASES) {
  test(`${name}: only the settings are stored, under the store id`, () => {
    localStorage.clear();
    persistedPinia();
    const store = useStore();

    store.$patch({ [kept[0]]: store[kept[0]] });

    assert.deepEqual(Object.keys(stored(key)).sort(), [...kept].sort());
  });
}

test('pins: run state from an older version is dropped, the settings survive', () => {
  localStorage.clear();
  // What older versions wrote: the whole state, here from a restart mid-upgrade and mid-scan
  localStorage.setItem(
    'pins',
    JSON.stringify({
      timeSyncEnabled: true,
      timeSyncChosen: true,
      suppressTimeWarning: false,
      activeOperation: 'upgrade',
      terminalStatus: 'Running',
      currentJobId: 'job-123',
      isScanning: true,
      wifiPassword: 'secret',
      terminalLogs: ['line'],
    })
  );
  persistedPinia();
  const pins = usePinsStore();

  assert.equal(pins.timeSyncEnabled, true);
  assert.equal(pins.timeSyncChosen, true);
  assert.equal(pins.shouldShowUpgradeOverlay, false);
  assert.equal(pins.currentJobId, null);
  assert.equal(pins.isScanning, false);
  assert.equal(pins.wifiPassword, '');
  assert.deepEqual(pins.terminalLogs, []);
});

test('pins: a running upgrade, a scan and a typed password are not written', async () => {
  localStorage.clear();
  persistedPinia();
  const pins = usePinsStore();

  pins.setActiveOperation('upgrade');
  pins.setTerminalStatus('Running');
  pins.isScanning = true;
  pins.wifiPassword = 'secret';
  pins.appendTerminalLog('line');
  pins.setTimeSync(true);
  // Direct state writes reach the subscription on the next tick
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(stored('pins'), {
    timeSyncEnabled: true,
    timeSyncChosen: true,
    suppressTimeWarning: false,
  });
});

test('observation planer: restored blob preview URLs from an older version are dropped', () => {
  localStorage.clear();
  localStorage.setItem(
    'observationPlanerStore',
    JSON.stringify({ q: 'M31', previewCache: { a: 'blob:http://x/dead' } })
  );
  persistedPinia();
  const planer = useObservationPlanerStore();

  assert.equal(planer.q, 'M31');
  assert.deepEqual(planer.previewCache, {});
});

test('sequence shortcuts: the sequence list is not restored, the shortcuts are', () => {
  localStorage.clear();
  localStorage.setItem(
    'shortcuts',
    JSON.stringify({
      shortcuts: [{ id: 's1' }],
      availableSequences: [{ name: 'old' }],
      isLoadingSequences: true,
    })
  );
  persistedPinia();
  const shortcuts = useShortcutsStore();

  assert.deepEqual(shortcuts.shortcuts, [{ id: 's1' }]);
  assert.deepEqual(shortcuts.availableSequences, []);
  assert.equal(shortcuts.isLoadingSequences, false);
});
