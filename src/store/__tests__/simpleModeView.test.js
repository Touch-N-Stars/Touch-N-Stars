import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
const { useSettingsStore } = await import('@/store/settingsStore');

function setup(viewMode) {
  freshPinia();
  const store = useSettingsStore();
  store.setSequenceViewMode(viewMode);
  return store;
}

test('choosing all functions brings back the view the preselection replaced', () => {
  const store = setup('full');
  store.preselectSimpleMode();
  assert.equal(store.sequence.viewMode, 'simple');
  store.setSimpleModeEnabled(false);
  assert.equal(store.sequence.viewMode, 'full');
});

test('confirming the preselection does not forget the former view', () => {
  const store = setup('flow');
  store.preselectSimpleMode();
  store.setSimpleModeEnabled(true);
  store.setSimpleModeEnabled(false);
  assert.equal(store.sequence.viewMode, 'flow');
});

test('a view chosen in the simple mode stays', () => {
  const store = setup('full');
  store.setSimpleModeEnabled(true);
  store.setSequenceViewMode('flow');
  store.setSimpleModeEnabled(false);
  assert.equal(store.sequence.viewMode, 'flow');
});

test('the simple view of a user without the simple mode is left alone', () => {
  const store = setup('simple');
  store.setSimpleModeEnabled(false);
  assert.equal(store.sequence.viewMode, 'simple');
});
