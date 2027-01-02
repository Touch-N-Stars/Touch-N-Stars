import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
globalThis.document ??= { documentElement: { dataset: {} } };

const { landscapeAfterResize } = await import('@/composables/useOrientation');

const size = (width, height) => ({ width, height });

test('without typing the longer side decides', () => {
  assert.equal(landscapeAfterResize(false, size(390, 844), size(844, 390), false), true);
  assert.equal(landscapeAfterResize(true, size(844, 390), size(390, 844), false), false);
  assert.equal(landscapeAfterResize(false, size(1200, 1300), size(1200, 700), false), true);
});

test('the keyboard does not turn an upright phone to landscape', () => {
  assert.equal(landscapeAfterResize(false, size(360, 640), size(360, 300), true), false);
  assert.equal(landscapeAfterResize(false, size(360, 300), size(360, 640), true), false);
});

test('the keyboard keeps a phone held sideways in landscape', () => {
  assert.equal(landscapeAfterResize(true, size(844, 390), size(844, 180), true), true);
});

test('turning the phone with the keyboard open still switches', () => {
  assert.equal(landscapeAfterResize(false, size(360, 300), size(640, 160), true), true);
  assert.equal(landscapeAfterResize(true, size(640, 160), size(360, 300), true), false);
});
