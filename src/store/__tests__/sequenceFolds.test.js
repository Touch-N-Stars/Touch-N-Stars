import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { useSequenceV2Store } = await import('@/store/sequenceV2Store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { apiStore } = await import('@/store/store');
const { default: apiService } = await import('@/services/apiService');

const tree = () => [
  { Id: 'root', GlobalTriggers: [] },
  { Id: 'start', Name: 'Start', Items: [] },
  {
    Id: 'targets',
    Name: 'Targets',
    Items: [
      {
        Id: 'm31',
        Name: 'M31',
        Items: [{ Id: 'lrgb', Name: 'LRGB', Items: [{ Id: 'step', Name: 'L' }] }],
      },
    ],
  },
];

function setup() {
  freshPinia();
  const store = useSequenceV2Store();
  store.data = tree();
  return { store, settings: useSettingsStore() };
}

test('folding is saved in the settings and found again after a restart of NINA', async (t) => {
  const { store, settings } = setup();
  store.toggleFolded('lrgb');
  assert.equal(store.isFolded('lrgb'), true);
  assert.deepEqual(settings.sequence.foldedContainers, { 'area2/M31#0/LRGB#0': true });

  store.stopPolling();
  assert.equal(store.isFolded('lrgb'), true, 'the view does not jump while the app is paused');

  // The restarted NINA uses the Ids again, for other containers.
  const restarted = tree();
  restarted[2].Items[0].Id = 'lrgb';
  restarted[2].Items[0].Items[0].Id = 'm31';
  const original = apiService.fetchSequenceCurrent;
  t.after(() => (apiService.fetchSequenceCurrent = original));
  apiService.fetchSequenceCurrent = async () => restarted;
  apiStore().isBackendReachable = true;
  assert.equal(await store.loadCurrent(), true);
  assert.deepEqual([store.isFolded('lrgb'), store.isFolded('m31')], [false, true]);

  store.toggleFolded('m31');
  assert.deepEqual(settings.sequence.foldedContainers, {});
});

test('settings persisted before the fold state existed still work', () => {
  const { store, settings } = setup();
  settings.sequence = undefined;
  store.toggleFolded('m31');
  assert.equal(store.isFolded('m31'), true);
  assert.deepEqual(settings.sequence.foldedContainers, { 'area2/M31#0': true });
});

test('unfoldAround opens the containers around an entity, not the entity itself', () => {
  const { store } = setup();
  for (const id of ['targets', 'm31', 'lrgb']) store.toggleFolded(id);
  store.unfoldAround('lrgb');
  assert.deepEqual(
    ['targets', 'm31', 'lrgb'].map((id) => store.isFolded(id)),
    [false, false, true]
  );
  store.unfoldAround('step');
  assert.equal(store.isFolded('lrgb'), false);
});
