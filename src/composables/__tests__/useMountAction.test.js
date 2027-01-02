import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { useToastStore } = await import('@/store/toastStore');
const { useFramingStore } = await import('@/store/framingStore');
const { useMountAction } = await import('@/composables/useMountAction');
const { default: apiService } = await import('@/services/apiService');

const CONFIRM = {
  title: 'components.mount.control.confirmHomeTitle',
  message: 'components.mount.control.confirmHomeMessage',
  button: 'components.mount.control.home',
};

function setup(t, { answer = { Success: true }, confirmed = true, confirm = CONFIRM } = {}) {
  freshPinia();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const toastStore = useToastStore();
  const asked = t.mock.method(toastStore, 'showConfirmation', async () => confirmed);
  const toasts = t.mock.method(toastStore, 'showToast', () => {});
  const sent = t.mock.method(apiService, 'mountAction', async () => answer);
  const { result, unmount } = mountComposable(
    () => useMountAction('home', { errorKey: 'components.backendErrors.mountHome', confirm }),
    { plugins: [i18n] }
  );
  t.after(unmount);
  return { ...result, asked, toasts, sent };
}

test('a declined confirmation sends nothing', async (t) => {
  const { run, asked, sent } = setup(t, { confirmed: false });
  await run();
  assert.equal(asked.mock.callCount(), 1);
  assert.equal(sent.mock.callCount(), 0);
});

test('a confirmed action is sent and lights up green', async (t) => {
  const { run, sent, toasts, statusClass } = setup(t);
  await run();
  assert.deepEqual(sent.mock.calls[0].arguments, ['home']);
  assert.equal(statusClass.value, 'glow-green');
  assert.equal(toasts.mock.callCount(), 0);
});

test('an action without a confirmation is sent at once', async (t) => {
  const { run, asked, sent } = setup(t, { confirm: null });
  await run();
  assert.equal(asked.mock.callCount(), 0);
  assert.equal(sent.mock.callCount(), 1);
});

for (const status of [409, 500]) {
  test(`a refusal with ${status} shows the reason of the backend`, async (t) => {
    const answer = apiFailure(status, { Error: 'park failed' });
    const { run, toasts, statusClass } = setup(t, { answer });
    await run();
    const [toast] = toasts.mock.calls[0].arguments;
    assert.equal(toast.type, 'error');
    assert.equal(toast.message, 'park failed');
    assert.equal(statusClass.value, 'glow-red');
  });
}

test('a slew stop that fails stays on screen until dismissed', async (t) => {
  freshPinia();
  const toasts = t.mock.method(useToastStore(), 'showToast', () => {});
  t.mock.method(apiService, 'slewStop', async () => apiFailure(500, { Error: 'no answer' }));
  await useFramingStore().slewStop();
  const [toast] = toasts.mock.calls[0].arguments;
  assert.equal(toast.message, 'no answer');
  assert.equal(toast.autoClose, false);
});
