import { test } from 'node:test';
import assert from 'node:assert/strict';
import en from '../../locales/en.json' with { type: 'json' };
import {
  searchSettings,
  settingAxisLabel,
  settingChanged,
  settingSections,
  settingValueText,
  summarySettings,
} from '../nativeGuiderSettings.js';

const lookup = (key) => key.split('.').reduce((node, part) => node?.[part], en);
const i18n = { t: (key) => lookup(key) ?? key, te: (key) => typeof lookup(key) === 'string' };

const setting = (name, type, value, defaultValue, rest = {}) => ({
  name,
  type,
  value,
  defaultValue,
  group: 'Algorithms',
  ...rest,
});

test('settingChanged compares by type', () => {
  assert.equal(settingChanged(setting('A', 'double', '0,70', '0.7')), false);
  assert.equal(settingChanged(setting('A', 'double', '0.65', '0.7')), true);
  assert.equal(settingChanged(setting('A', 'bool', 'True', 'true')), false);
  assert.equal(settingChanged(setting('A', 'enum', 'Spiral', 'Random')), true);
  assert.equal(settingChanged(setting('A', 'action', '', '')), false);
  assert.equal(settingChanged(setting('A', 'string', 'x', null)), false);
});

test('settingValueText says what a value means', () => {
  const text = (...args) => settingValueText(i18n, setting(...args));
  assert.equal(text('ExposureSeconds', 'double', '2', '2', { unit: 's' }), '2 s');
  assert.equal(text('DecAggression', 'double', '1.0', '1.0'), '1');
  assert.equal(text('MultiStar', 'bool', 'true', 'true'), 'on');
  assert.equal(text('DecGuideMode', 'enum', 'North', 'Auto'), 'North only');
  assert.equal(text('RaMinMove', 'double', '0', '0', { unit: 'px' }), 'Automatic');
  assert.equal(text('RaMinMove', 'double', '0.2', '0', { unit: 'px' }), '0.2 px');
  assert.equal(text('RaAggression', 'double', '0', '0.7'), '0', 'zero is a value here');
  assert.equal(text('Gain', 'int', '-1', '-1'), 'default');
  assert.equal(settingValueText(i18n, setting('Gain', 'int', '-1', '-1'), 120), 'default (120)');
});

test('settingSections splits by axis and only where there is one', () => {
  const list = ['DecMinMove', 'RaMinMove', 'MinPulseMs'].map((n) => setting(n, 'int', '0', '0'));
  assert.deepEqual(
    settingSections(list).map(({ axis, settings }) => [axis, settings[0].name]),
    [
      ['ra', 'RaMinMove'],
      ['dec', 'DecMinMove'],
      ['both', 'MinPulseMs'],
    ]
  );
  assert.deepEqual(settingSections([list[2]]), [{ axis: null, settings: [list[2]] }]);
});

test('the label below an axis heading leaves the axis out', () => {
  const ra = settingAxisLabel(i18n, { name: 'RaMinMove' });
  assert.equal(ra, settingAxisLabel(i18n, { name: 'DecMinMove' }));
  assert.equal(settingAxisLabel(i18n, { name: 'NewOne', label: 'New one' }), 'New one');
});

test('summarySettings names only settings that are shown', () => {
  const settings = [setting('Gain', 'int', '-1', '-1')];
  assert.deepEqual(summarySettings({ group: 'Camera', settings }), settings);
  assert.deepEqual(summarySettings({ group: 'Unknown', settings }), []);
});

test('searchSettings finds the PHD2 words, advanced settings, and only what applies', () => {
  const settings = [
    setting('RaAlgorithm', 'enum', 'Hysteresis', 'Hysteresis', { label: 'RA algorithm' }),
    setting('RaMinMove', 'double', '0', '0', {
      label: 'RA min move',
      dependsOn: 'RaAlgorithm',
      appliesTo: ['Hysteresis'],
    }),
    setting('DecMinMove', 'double', '0', '0', {
      label: 'Dec min move',
      dependsOn: 'RaAlgorithm',
      appliesTo: ['None'],
    }),
    setting('MinSnr', 'double', '6', '6', { label: 'Min star SNR', group: 'Stars' }),
  ];
  const names = (query) =>
    searchSettings(i18n, settings, query).flatMap((g) => g.settings.map((s) => s.name));
  assert.deepEqual(names('min move'), ['RaMinMove'], 'the explanations naming it do not count');
  assert.deepEqual(names('MOVE ra'), ['RaMinMove']);
  assert.deepEqual(names('snr'), ['MinSnr']);
  assert.deepEqual(names('  '), []);
  assert.deepEqual(names('nothing like that'), []);
});
