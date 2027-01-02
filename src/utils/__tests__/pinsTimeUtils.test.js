import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMountClock } from '../pinsTimeUtils.js';

test('the clock of the mount is UTC, also if the driver does not say so', () => {
  const expected = Date.UTC(2026, 11, 25, 21, 30, 16, 500);
  assert.equal(parseMountClock('2026-12-25T21:30:16.5Z').getTime(), expected);
  assert.equal(parseMountClock('2026-12-25T21:30:16.5').getTime(), expected);
  assert.equal(parseMountClock('2026-12-25T22:30:16.5+01:00').getTime(), expected);
});

test('a mount without a clock has no time', () => {
  assert.equal(parseMountClock(undefined), null);
  assert.equal(parseMountClock(null), null);
  assert.equal(parseMountClock('0001-01-01T00:00:00'), null);
  assert.equal(parseMountClock('0001-01-01T00:00:00Z'), null);
  assert.equal(parseMountClock('not a time'), null);
});
