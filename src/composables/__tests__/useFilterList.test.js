import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const { useFilterList } = await import('@/composables/useFilterList');
const { default: apiService } = await import('@/services/apiService');

// A backend with a profile that takes the writes; `refuse` names a path it refuses once.
function setup(t, { refuse } = {}) {
  freshPinia();
  const profile = {
    FilterWheelSettings: {
      FilterWheelFilters: [
        { Name: 'L', Position: 0, FocusOffset: 0 },
        { Name: 'R', Position: 1, FocusOffset: 5 },
        { Name: 'Ha', Position: 2, FocusOffset: 12 },
      ],
    },
    PlateSolveSettings: { Filter: { Name: 'L', Position: 0 } },
  };
  const others = [];
  let refused = false;
  t.mock.method(apiService, 'profileChangeValue', async (path, value) => {
    if (path === refuse && !refused) {
      refused = true;
      return apiFailure(500, { Error: 'no' });
    }
    const [, list, index, field] = path.split('-');
    if (list === 'FilterWheelFilters') {
      profile.FilterWheelSettings.FilterWheelFilters[index][field] = value;
    } else others.push([path, value]);
    return { Success: true };
  });
  t.mock.method(apiService, 'getTrainedFlatSettings', async () => ({
    Success: true,
    Response: [
      { Filter: 1, Binning: { X: 1, Y: 1 }, Gain: 0, Offset: 0, Brightness: 10, Time: 1 },
      { Filter: 2, Binning: { X: 2, Y: 2 }, Gain: 0, Offset: 0, Brightness: 20, Time: 2 },
    ],
  }));
  t.mock.method(apiService, 'updateTrainedFlatSetting', async (index, position, binning) => {
    others.push(['trained', index, position, binning]);
    return { Success: true };
  });
  const toasts = t.mock.method(useToastStore(), 'showToast', () => {});
  const store = apiStore();
  store.profileInfo = structuredClone(profile);
  t.mock.method(store, 'fetchProfilInfos', async () => {
    store.profileInfo = structuredClone(profile);
  });
  const { result, unmount } = mountComposable(() => useFilterList());
  t.after(unmount);
  const names = () =>
    result.entries.value.map(({ filter }) => `${filter.Name} ${filter.FocusOffset}`);
  return { list: result, names, others, toasts };
}

test('two filters swap places, and what points to them moves along', async (t) => {
  const { list, names, others } = setup(t);
  assert.equal(await list.swap(0, 2), true);
  assert.deepEqual(names(), ['Ha 12', 'R 5', 'L 0']);
  assert.deepEqual(others, [
    ['PlateSolveSettings-Filter', '2'],
    ['trained', 1, 0, '2x2'],
  ]);
  assert.equal(list.busy.value, false);
});

test('a refused write takes the whole swap back', async (t) => {
  const { list, names, others, toasts } = setup(t, {
    refuse: 'FilterWheelSettings-FilterWheelFilters-2-FocusOffset',
  });
  assert.equal(await list.swap(0, 2), false);
  assert.deepEqual(names(), ['L 0', 'R 5', 'Ha 12']);
  assert.deepEqual(others, []);
  assert.equal(toasts.mock.callCount(), 1);
});
