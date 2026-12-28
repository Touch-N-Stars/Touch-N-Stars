import test from 'node:test';
import assert from 'node:assert/strict';
import { coolerPowerPercent } from '../coolerPower.js';

test('a reported cooler power is rounded, zero included', () => {
  assert.equal(coolerPowerPercent(42.6), 43);
  assert.equal(coolerPowerPercent(0), 0);
});

test('a power the camera does not report is null', () => {
  for (const value of [-1, NaN, 'NaN', null, undefined, '']) {
    assert.equal(coolerPowerPercent(value), null);
  }
});
