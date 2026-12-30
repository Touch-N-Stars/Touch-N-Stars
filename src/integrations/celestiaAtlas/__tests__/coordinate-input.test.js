import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCoordinate } from '../coordinateInput.js';

test('converts RA hours to degrees for decimal and sexagesimal inputs', () => {
  assert.equal(parseCoordinate('12,5', 'ra'), 187.5);
  assert.equal(parseCoordinate('12:30:00', 'ra'), 187.5);
  assert.equal(parseCoordinate('00 00 30.0', 'ra'), 0.125);
  assert.equal(parseCoordinate('0', 'ra'), 0);
});

test('preserves southern declinations and accepts both poles', () => {
  assert.equal(parseCoordinate('−00:30:00', 'dec'), -0.5);
  assert.equal(parseCoordinate('-5,25', 'dec'), -5.25);
  assert.equal(parseCoordinate('+90:00', 'dec'), 90);
  assert.equal(parseCoordinate('-90', 'dec'), -90);
});

test('rejects malformed or out-of-range values', () => {
  for (const value of [
    '',
    ' ',
    '1::2',
    '1.2:3',
    '1:60',
    '0:0:60',
    '1:2:3:4',
    'NaN',
    '1e1',
    '-90:00:01',
    '91',
  ]) {
    assert.equal(parseCoordinate(value, 'dec'), null, value);
  }
  for (const value of ['24', '-00:30', '25:01']) {
    assert.equal(parseCoordinate(value, 'ra'), null, value);
  }
});

test('accepts pasted coordinates with units and typographic signs', () => {
  assert.equal(parseCoordinate('05h35m17s', 'ra'), parseCoordinate('05:35:17', 'ra'));
  assert.equal(parseCoordinate('05 H 35 M 17,3 S', 'ra'), parseCoordinate('05:35:17.3', 'ra'));
  assert.equal(parseCoordinate(`-05°23'28"`, 'dec'), parseCoordinate('-05:23:28', 'dec'));
  assert.equal(parseCoordinate('–00° 30′ 00″', 'dec'), -0.5);
  assert.equal(parseCoordinate('–05:23:28', 'ra'), null);
  assert.equal(parseCoordinate('05h17s', 'ra'), null);
  assert.equal(parseCoordinate('05h35m60s', 'ra'), null);
  assert.equal(parseCoordinate('05h35m17s', 'dec'), null);
});
