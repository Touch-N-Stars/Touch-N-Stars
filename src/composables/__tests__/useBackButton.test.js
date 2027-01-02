import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { addBackHandler, useBackButton } from '@/composables/useBackButton';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

// Capacitor's web implementation of the App plugin stands in for the native one.
function setup(t) {
  t.mock.method(Capacitor, 'getPlatform', () => 'android');
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  t.after(() => delete globalThis.document);
  return {
    press: () => CapacitorApp.notifyListeners('backButton', {}),
    listening: () => CapacitorApp.hasListeners('backButton'),
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('one press reaches only the handler registered last', async (t) => {
  const { listening, press } = setup(t);
  const calls = [];
  const removeSheet = addBackHandler(() => calls.push('sheet'));
  const removeImage = addBackHandler(() => calls.push('image'));
  await settle();
  assert.equal(await listening(), true);

  await press();
  assert.deepEqual(calls, ['image']);

  removeImage();
  await press();
  assert.deepEqual(calls, ['image', 'sheet']);
  removeSheet();
  await settle();
});

test('a handler that is covered passes the press on', async (t) => {
  const { press } = setup(t);
  let dialog = 0;
  const removeDialog = addBackHandler(() => dialog++);
  const removeCovered = addBackHandler(() => false);
  await settle();
  await press();
  assert.equal(dialog, 1);
  removeDialog();
  removeCovered();
  await settle();
});

test('the native listener lives only while something wants the press', async (t) => {
  const { listening } = setup(t);
  const open = ref(false);
  const { unmount } = mountComposable(() => useBackButton(open, () => {}));
  assert.equal(await listening(), false);

  open.value = true;
  await settle();
  assert.equal(await listening(), true);

  open.value = false;
  await settle();
  assert.equal(await listening(), false);

  open.value = true;
  await settle();
  unmount();
  await settle();
  assert.equal(await listening(), false);
});
