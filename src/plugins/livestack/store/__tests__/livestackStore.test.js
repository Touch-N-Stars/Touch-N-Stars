import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia, setActivePinia } from 'pinia';

import apiService from '@/services/apiService';
import { apiFailure } from '@/test-helpers/apiFailure.js';
import { useLivestackStore } from '../livestackStore.js';

function setup(t) {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  t.after(() => delete globalThis.localStorage);
  setActivePinia(createPinia());
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const store = useLivestackStore();
  store.setTrackingStacks(true);
  return store;
}

const stack = (filter, count, target = 'M 42') => ({ target, filter, count });

test('stacks found on the first look have no time, a changed count is a new picture', (t) => {
  const store = setup(t);
  store.makeAvailableImages([stack('Ha', 5), stack('OIII', 3)]);
  assert.equal(store.selectedStack.filter, 'Ha');
  assert.equal(store.selectedStack.updatedAt, null);

  t.mock.timers.tick(1000);
  store.makeAvailableImages([stack('Ha', 6), stack('OIII', 3)]);
  assert.equal(store.selectedStack.revision, 1);
  assert.equal(store.selectedStack.updatedAt, 2000);
  assert.equal(store.availableImages[1].revision, 0);
});

test('the last frame is followed until a filter is chosen by hand', (t) => {
  const store = setup(t);
  store.makeAvailableImages([stack('Ha', 5), stack('OIII', 3)]);
  store.updateCountForTargetFilter('M 42', 'OIII', 4);
  assert.equal(store.selectedFilter.label, 'OIII');

  store.choose({ filter: 'Ha' });
  t.mock.timers.tick(1000);
  store.updateCountForTargetFilter('M 42', 'OIII', 5);
  assert.equal(store.selectedFilter.label, 'Ha');
  // The setting is shared by all devices of the rig and stays
  assert.equal(store.isTrackingStacks, true);

  store.setTrackingStacks(true);
  assert.equal(store.selectedFilter.label, 'OIII');
});

test('a failed request keeps the known stacks, an empty list drops the selection', async (t) => {
  const store = setup(t);
  store.makeAvailableImages([stack('Ha', 5)]);
  t.mock.method(apiService, 'livestackImageAvailable', async () => apiFailure(500));
  assert.equal(await store.checkImageAvailability(), false);
  assert.equal(store.selectedStack.count, 5);

  apiService.livestackImageAvailable.mock.mockImplementation(async () => ({
    Success: true,
    Response: [],
  }));
  await store.checkImageAvailability();
  assert.equal(store.selectedStack, null);
  assert.equal(store.selectedTarget, null);
});
