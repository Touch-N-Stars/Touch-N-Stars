import test from 'node:test';
import assert from 'node:assert/strict';
import { nightLine, nightSpan } from '../nightLine.js';

const MUNICH = { lat: 48.1, lon: 11.6 };
const HOUR = 3600000;

test('by day the coming night, at night the running one', () => {
  const noon = Date.UTC(2026, 11, 23, 11);
  const coming = nightSpan(noon, MUNICH);
  assert.equal(coming.isDark, false);
  assert.ok(coming.duskMs > noon && coming.dawnMs - coming.duskMs > 11 * HOUR);

  const running = nightSpan(Date.UTC(2026, 11, 23, 23), MUNICH);
  assert.equal(running.isDark, true);
  assert.ok(Math.abs(running.duskMs - coming.duskMs) <= 5 * 60000);
  assert.ok(Math.abs(running.dawnMs - coming.dawnMs) <= 5 * 60000);
});

test('no night without a location or under the midnight sun', () => {
  assert.equal(nightSpan(Date.UTC(2026, 11, 23), null), null);
  assert.equal(nightSpan(Date.UTC(2026, 5, 21), { lat: 78, lon: 15 }), null);
});

test('the line shows what was imaged and what is planned', () => {
  const span = { duskMs: 0, dawnMs: 10 * HOUR };
  const line = nightLine(span, { nowMs: 4 * HOUR, firstMs: HOUR, endMs: 12 * HOUR });
  assert.equal(line.now, 40);
  assert.deepEqual(line.done, { from: 10, to: 40 });
  assert.deepEqual(line.planned, { from: 40, to: 100 });
  assert.equal(nightLine(span, { nowMs: HOUR }).planned, null);
  // The rig works before dusk already
  assert.equal(nightLine(span, { nowMs: -HOUR }).now, 0);
});
