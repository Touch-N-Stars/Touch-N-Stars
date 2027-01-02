import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const { useDomeControl } = await import('@/composables/useDomeControl');
const { default: apiService } = await import('@/services/apiService');

// A dome that reports `rig.info`, whatever was sent.
function setup(t, answer = { Success: true }) {
  freshPinia();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rig = { info: { Connected: true, ShutterStatus: 'ShutterClosed' }, sent: [] };
  t.mock.method(apiService, 'domeAction', async (path) => {
    if (path === 'info') return { Success: true, Response: { ...rig.info } };
    rig.sent.push(path);
    return answer;
  });
  const toasts = t.mock.method(useToastStore(), 'showToast', () => {});
  const store = apiStore();
  store.clearAllStates();
  store.isDomeConnected = true;
  store.domeInfo = { ...rig.info };
  const { result, unmount } = mountComposable(() => useDomeControl());
  t.after(unmount);
  const advance = async (times = 1) => {
    for (let i = 0; i < times; i++) {
      await settle();
      t.mock.timers.tick(500);
      await settle();
    }
  };
  return { rig, store, toasts, control: result, advance };
}

test('opening stays pending until the shutter moves', async (t) => {
  const { rig, control, advance } = setup(t);
  const done = control.move('open');
  await advance(3);
  assert.equal(control.pending.value, 'open');
  rig.info.ShutterStatus = 'ShutterOpening';
  await advance(2);
  await done;
  assert.equal(control.pending.value, null);
  assert.equal(control.unanswered.value, null);
});

test('a shutter that never moves is said so, until it moves after all', async (t) => {
  const { rig, store, control, advance } = setup(t);
  const done = control.move('open');
  await advance(45);
  await done;
  assert.equal(control.pending.value, null);
  assert.equal(control.unanswered.value, 'open');
  rig.info.ShutterStatus = 'ShutterOpening';
  await store.refreshDeviceInfo('dome');
  await settle();
  assert.equal(control.unanswered.value, null);
});

test('while the mount parks first, the shutter is not reported as standing still', async (t) => {
  const { rig, store, control, advance } = setup(t);
  rig.info.ShutterStatus = 'ShutterOpen';
  store.mountInfo = { Connected: true, Slewing: true };
  const done = control.move('close');
  await advance(100);
  assert.equal(control.pending.value, 'close');
  rig.info.ShutterStatus = 'ShutterClosing';
  await advance(2);
  await done;
  assert.equal(control.unanswered.value, null);
});

test('stop goes out at once and ends the wait for a movement', async (t) => {
  const { rig, control, advance } = setup(t);
  const done = control.move('open');
  await advance(2);
  await control.stop();
  assert.equal(control.pending.value, null);
  await advance(50);
  await done;
  assert.deepEqual(rig.sent, ['open', 'stop']);
  assert.equal(control.unanswered.value, null);
});

test('a refused command shows the reason and does not wait', async (t) => {
  const { toasts, control } = setup(t, apiFailure(409, { Error: 'Shutter is closing' }));
  await control.move('slew', 180);
  assert.equal(control.pending.value, null);
  assert.equal(toasts.mock.callCount(), 1);
  assert.equal(toasts.mock.calls[0].arguments[0].message, 'Shutter is closing');
  await control.stop();
  assert.equal(toasts.mock.callCount(), 2);
});

test('a request canceled on app resume is no refusal', async (t) => {
  const { toasts, control } = setup(t, apiFailure(499, { Error: 'Request canceled' }));
  await control.move('close');
  assert.equal(control.pending.value, null);
  assert.equal(control.unanswered.value, null);
  assert.equal(toasts.mock.callCount(), 0);
});
