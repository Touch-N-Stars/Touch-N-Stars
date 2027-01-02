import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createI18n } from 'vue-i18n';
import { guiderStatusText } from '../guiderStatusText.js';

const messages = JSON.parse(
  readFileSync(new URL('../../locales/de.json', import.meta.url), 'utf8')
);
const { t } = createI18n({ legacy: false, locale: 'de', messages: { de: messages } }).global;

test('the status lines of the guider come in the language of the app', () => {
  const expected = {
    Settling: 'Einpendeln',
    Settled: 'Eingependelt',
    'Settling: 0.20 px, 9/10 s': 'Einpendeln: 0.20 px, 9/10 s',
    Calibrating: 'Kalibrierung',
    'Starting calibration': 'Kalibrierung beginnt',
    'West step   3, dist=12.3': 'West, Schritt 3 (12.3 px)',
    'North step  12, dist= 4,5': 'Nord, Schritt 12 (4,5 px)',
    'Calibrating: Clearing backlash step   2': 'Kalibrierung: Spiel wird überwunden, Schritt 2',
    'Nudge South   4': 'Süd, Schritt 4',
    'South step 4': 'Süd, Schritt 4',
    'Calibrating: Dec play: North 598 ms': 'Kalibrierung: Dec-Spiel messen, Nord 598 ms',
    'Dec play measured': 'Dec-Spiel gemessen',
  };
  for (const [english, german] of Object.entries(expected)) {
    assert.equal(guiderStatusText(t, english), german);
  }
});

test('an unknown line stays as it is', () => {
  assert.equal(guiderStatusText(t, 'Something new 5'), 'Something new 5');
  assert.equal(guiderStatusText(t, 'Settling somewhere else'), 'Settling somewhere else');
  assert.equal(guiderStatusText(t, undefined), '');
});
