import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useToastStore } = await import('@/store/toastStore');
const { useFilterOffsets } = await import('@/composables/useFilterOffsets');
const { default: apiService } = await import('@/services/apiService');

const settle = () => new Promise((resolve) => setImmediate(resolve));
const pending = (focus) => ({
  State: 'PendingResult',
  Measurements: [{ Position: 0, Loop: 1, FocusPosition: focus }],
});

// `backend` answers with its status and result
async function setup(t, backend) {
  freshPinia();
  t.mock.method(apiService, 'filterOffsetStatus', async () =>
    backend.status ? { Success: true, Response: backend.status } : apiFailure(404, {})
  );
  t.mock.method(apiService, 'filterOffsetResult', async () => ({
    Success: true,
    Response: backend.result,
  }));
  const profile = t.mock.method(apiStore(), 'fetchProfilInfos', async () => {});
  const toasts = t.mock.method(useToastStore(), 'showToast', () => {});
  const { result: offsets, unmount } = mountComposable(() => useFilterOffsets());
  t.after(unmount);
  await settle();
  return { offsets, profile, toasts };
}

test('a result that waits is there after the page was closed', async (t) => {
  const { offsets } = await setup(t, { status: pending(10), result: { run: 1 } });
  assert.deepEqual(offsets.result.value, { run: 1 });
  assert.equal(offsets.active.value, true);
});

test('the result of the next run replaces the old one, also when the run itself was missed', async (t) => {
  const backend = { status: pending(10), result: { run: 1 } };
  const { offsets } = await setup(t, backend);
  Object.assign(backend, { status: pending(20), result: { run: 2 } });
  await offsets.refresh();
  await settle();
  assert.deepEqual(offsets.result.value, { run: 2 });
});

test('accepting reads the profile again; a refusal keeps the result and says why', async (t) => {
  const backend = { status: pending(10), result: { run: 1 } };
  const { offsets, profile, toasts } = await setup(t, backend);
  const apply = t.mock.method(apiService, 'filterOffsetApply', async () =>
    apiFailure(500, { Error: 'no' })
  );
  await offsets.apply(2);
  assert.equal(toasts.mock.callCount(), 1);
  assert.deepEqual(offsets.result.value, { run: 1 });

  apply.mock.mockImplementation(async () => {
    backend.status = { State: 'Idle' };
    return { Success: true };
  });
  await offsets.apply(2);
  await settle();
  assert.deepEqual(apply.mock.calls[1].arguments, [2]);
  assert.equal(offsets.result.value, null);
  assert.equal(profile.mock.callCount(), 2);
});

test('a plugin without the measurement is told apart from one that does not answer', async (t) => {
  const { offsets } = await setup(t, {});
  assert.equal(offsets.unavailable.value, true);
});

test('the answer of the former rig is dropped', async (t) => {
  const { offsets } = await setup(t, { status: { State: 'Idle' } });
  let answer;
  apiService.filterOffsetStatus.mock.mockImplementation(
    () => new Promise((resolve) => (answer = resolve))
  );
  const request = offsets.refresh();
  useSettingsStore().selectedInstanceId = 'other';
  await settle();
  answer({ Success: true, Response: { State: 'Running' } });
  await request;
  assert.equal(offsets.status.value, null);
});
