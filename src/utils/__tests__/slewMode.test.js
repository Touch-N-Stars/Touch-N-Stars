import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLEW_MODES, slewMode, slewModeSettings } from '@/utils/slewMode';

test('every mode survives being stored', () => {
  for (const mode of SLEW_MODES) assert.equal(slewMode(slewModeSettings(mode), true), mode);
});

test('without a rotator the target is still centered', () => {
  assert.equal(slewMode(slewModeSettings('rotate'), false), 'center');
});

test('"rotate" alone, as older versions could store it, is told as such', () => {
  assert.equal(slewMode({ useCenter: false, useRotate: true }, true), 'rotate');
  assert.equal(slewMode({ useCenter: false, useRotate: true }, false), 'slew');
  assert.equal(slewMode(undefined), 'slew');
});
