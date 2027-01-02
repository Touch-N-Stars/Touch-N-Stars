import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useToastStore } = await import('@/store/toastStore');
const { useDeviceToggles } = await import('@/composables/useDeviceToggles');
const { default: apiService } = await import('@/services/apiService');

// A flat panel whose light NINA reports as `rig.light`, whatever was sent.
function setup(t, answer = { Success: true }) {
  freshPinia();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rig = { light: false, sent: [], asked: 0 };
  t.mock.method(apiService, 'flatdeviceAction', async () => {
    rig.asked += 1;
    return { Success: true, Response: { Connected: true, LightOn: rig.light } };
  });
  const toasts = t.mock.method(useToastStore(), 'showToast', () => {});
  const store = apiStore();
  store.clearAllStates();
  store.isFlatdeviceConnected = true;
  store.flatdeviceInfo = { Connected: true, LightOn: false };
  const { result, unmount } = mountComposable(() =>
    useDeviceToggles('flatdevice', 'components.backendErrors.flatLight')
  );
  t.after(unmount);
  const tap = () =>
    result.toggle(
      'light',
      () => store.flatdeviceInfo.LightOn,
      async (on) => {
        rig.sent.push(on);
        return answer;
      }
    );
  const shown = () => result.shown('light', store.flatdeviceInfo.LightOn);
  const advance = async (times = 1) => {
    for (let i = 0; i < times; i++) {
      await settle();
      t.mock.timers.tick(500);
      await settle();
    }
  };
  return { rig, toasts, tap, shown, advance, unmount, pending: () => result.isPending('light') };
}

test('a switch shows the requested state at once and stays pending until confirmed', async (t) => {
  const { rig, tap, shown, pending, advance } = setup(t);
  const done = tap();
  assert.equal(shown(), true);
  assert.equal(pending(), true);
  await advance(2);
  assert.equal(pending(), true);
  rig.light = true;
  await advance();
  await done;
  assert.equal(shown(), true);
  assert.equal(pending(), false);
});

test('a second tap while pending sends nothing', async (t) => {
  const { rig, tap, advance } = setup(t);
  const done = tap();
  await tap();
  rig.light = true;
  await advance();
  await done;
  assert.deepEqual(rig.sent, [true]);
});

test('a refusal brings the reported state back and says why', async (t) => {
  const { tap, shown, pending, toasts } = setup(t, apiFailure(409, { Error: 'not connected' }));
  await tap();
  assert.equal(shown(), false);
  assert.equal(pending(), false);
  assert.equal(toasts.mock.calls[0].arguments[0].message, 'not connected');
});

test('without a confirmation the reported state comes back', async (t) => {
  const { tap, shown, pending, advance } = setup(t);
  const done = tap();
  await advance(30);
  await done;
  assert.equal(shown(), false);
  assert.equal(pending(), false);
});

test('leaving the page ends the extra requests', async (t) => {
  const { rig, tap, advance, unmount } = setup(t);
  const done = tap();
  await advance();
  unmount();
  await advance();
  await done;
  const { asked } = rig;
  await advance(3);
  assert.equal(rig.asked, asked);
});
