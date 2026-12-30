import test from 'node:test';
import assert from 'node:assert/strict';
import { clockCompassBearing } from '../compassBearing.js';

test('clock drift preserves the exact angle after a pan until the displayed tenth changes', () => {
  let angle = 193.417;
  for (const next of [193.421, 193.435, 193.449]) {
    angle = clockCompassBearing(angle, next);
    assert.equal(angle, 193.417);
  }
  assert.equal(clockCompassBearing(angle, 193.451), 193.451);
  assert.equal(clockCompassBearing(angle, 193.349), 193.349);
});

test('clock updates cross north in both directions', () => {
  assert.equal(clockCompassBearing(359.99, 0.01), 0.01);
  assert.equal(clockCompassBearing(0.01, 359.99), 359.99);
});
