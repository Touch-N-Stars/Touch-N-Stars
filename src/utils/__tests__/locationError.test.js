import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { locationErrorReason } from '../locationError.js';

test('a page without https is named as the reason, not the permission', () => {
  assert.equal(locationErrorReason({ code: 1 }, true), 'insecure');
  assert.equal(locationErrorReason({ code: 1 }, false), 'denied');
});

test('browser and app errors lead to the same reasons', () => {
  assert.equal(locationErrorReason({ code: 3 }, false), 'timeout');
  assert.equal(locationErrorReason({ code: 'OS-PLUG-GLOC-0010' }, false), 'timeout');
  assert.equal(locationErrorReason({ code: 'OS-PLUG-GLOC-0003' }, false), 'denied');
  assert.equal(locationErrorReason({ code: 'OS-PLUG-GLOC-0007' }, false), 'disabled');
});

test('anything else is a plain failure', () => {
  for (const error of [{ code: 2 }, new Error('boom'), undefined]) {
    assert.equal(locationErrorReason(error, false), 'failed');
  }
});

test('every reason has a text', () => {
  const en = JSON.parse(readFileSync(new URL('../../locales/en.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(en.components.setupWizard.location.gpsErrors).sort(), [
    'denied',
    'disabled',
    'failed',
    'insecure',
    'timeout',
  ]);
});
