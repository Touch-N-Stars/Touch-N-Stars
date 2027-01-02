import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUpdateCheckDue, pendingKey } from '../pinsUpdateCheck.js';

const HOUR = 60 * 60 * 1000;
const now = 1_000 * HOUR;
const rig = { host: '10.0.0.25', pinsVersion: '3.3', appVersion: '7.0.0', now };
const record = { host: '10.0.0.25', pinsVersion: '3.3', appVersion: '7.0.0', at: now - HOUR };

test('the check runs once a day', () => {
  assert.equal(isUpdateCheckDue(null, rig), true);
  assert.equal(isUpdateCheckDue(record, rig), false);
  assert.equal(isUpdateCheckDue({ ...record, at: now - 25 * HOUR }, rig), true);
  assert.equal(isUpdateCheckDue({ ...record, at: now + HOUR }, rig), true, 'clock set back');
});

test('a new app, another PINS or another rig is checked at once', () => {
  assert.equal(isUpdateCheckDue(record, { ...rig, appVersion: '7.0.1' }), true);
  assert.equal(isUpdateCheckDue(record, { ...rig, pinsVersion: '3.4' }), true);
  assert.equal(isUpdateCheckDue(record, { ...rig, host: '10.0.0.26' }), true);
});

test('the pending updates are named regardless of their order', () => {
  const a = { name: 'pins', latestVersion: '2' };
  const b = { name: 'astap', latestVersion: '1' };
  assert.equal(pendingKey([a, b]), pendingKey([b, a]));
  assert.notEqual(pendingKey([a]), pendingKey([{ ...a, latestVersion: '3' }]));
});
