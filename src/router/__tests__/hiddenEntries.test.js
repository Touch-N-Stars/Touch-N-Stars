import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia, setActivePinia } from 'pinia';

// Enough of a browser for the router's web history
const storage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.localStorage ??= storage;
globalThis.location ??= { protocol: 'http:', host: 'tns', pathname: '/', search: '', hash: '' };
globalThis.history ??= { state: null, length: 1, replaceState() {}, pushState() {} };
globalThis.document ??= {
  addEventListener() {},
  querySelector: () => null,
  documentElement: { style: {} },
};
globalThis.window ??= {
  location: globalThis.location,
  history: globalThis.history,
  addEventListener() {},
  removeEventListener() {},
  scrollTo() {},
};

setActivePinia(createPinia());
const { default: router } = await import('@/router/index.js');
const { useSettingsStore } = await import('@/store/settingsStore');
const settings = useSettingsStore();

// Before the first navigation is over the router takes "/" for the start of the app.
test('the four areas start with the overview even when the classic navigation hides it', async () => {
  settings.navbar.hiddenItems = ['overview', 'equipment'];
  settings.areaNavigation = true;
  await router.push('/');
  assert.equal(router.currentRoute.value.path, '/overview');
});

test('a link to the hidden equipment page leads there in both navigations', async () => {
  settings.navbar.hiddenItems = ['equipment'];
  for (const areas of [true, false]) {
    settings.areaNavigation = areas;
    await router.push('/camera');
    await router.push('/equipment');
    assert.equal(router.currentRoute.value.path, '/equipment');
  }
});
