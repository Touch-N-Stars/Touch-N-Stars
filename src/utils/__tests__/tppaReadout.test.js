import test from 'node:test';
import assert from 'node:assert/strict';
import { correction, isGoodError, readoutValue } from '../tppaReadout.js';

test('a value drops the sign and the parts that are zero in front', () => {
  assert.equal(readoutValue(-(9 / 60 + 21 / 3600)), '9′ 21″');
  assert.equal(readoutValue(2 / 60 + 5 / 3600), '2′ 05″');
  assert.equal(readoutValue(1 + 2 / 60 + 5 / 3600), '1° 02′ 05″');
  assert.equal(readoutValue(7 / 3600), '7″');
  assert.equal(readoutValue(59.7 / 3600), '1′ 00″');
  assert.equal(readoutValue(0), '0″');
  assert.equal(readoutValue(undefined), '');
});

test('the arrows follow the correction, the words the hemisphere', () => {
  const north = { azimuthDeg: 0.2, altitudeDeg: -0.1 };
  assert.deepEqual(correction(north), { altitude: 'up', azimuth: 'left', azimuthLabel: 'west' });
  assert.deepEqual(correction(north, true), {
    altitude: 'down',
    azimuth: 'left',
    azimuthLabel: 'east',
  });
  assert.deepEqual(correction({ azimuthDeg: -0.2, altitudeDeg: 0.1 }, true), {
    altitude: 'up',
    azimuth: 'right',
    azimuthLabel: 'west',
  });
});

test('below one arc minute is good', () => {
  assert.equal(isGoodError(0.9 / 60), true);
  assert.equal(isGoodError(1.1 / 60), false);
});
