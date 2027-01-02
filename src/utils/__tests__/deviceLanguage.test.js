import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceLanguage } from '../deviceLanguage.js';

const AVAILABLE = ['en', 'de', 'cz', 'cn', 'uk'];

test('takes the first preferred language the app speaks', () => {
  assert.equal(deviceLanguage(['de-AT', 'en'], AVAILABLE), 'de');
  assert.equal(deviceLanguage(['sv-SE', 'uk', 'de'], AVAILABLE), 'uk');
});

test('knows the codes the app names differently', () => {
  assert.equal(deviceLanguage(['cs-CZ'], AVAILABLE), 'cz');
  assert.equal(deviceLanguage(['zh-Hant-TW'], AVAILABLE), 'cn');
});

test('falls back to English', () => {
  assert.equal(deviceLanguage(['sv'], AVAILABLE), 'en');
  assert.equal(deviceLanguage(undefined, AVAILABLE), 'en');
});
