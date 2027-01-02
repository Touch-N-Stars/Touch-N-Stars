import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldFit } from '../fieldFit.js';

const FOV = { widthDeg: 2.4, heightDeg: 1.6 };

test('compares the long sides, whichever way the camera is mounted', () => {
  assert.equal(fieldFit({ major: 140, minor: 90 }, FOV), 'fits');
  assert.equal(fieldFit({ major: 140, minor: 90 }, { widthDeg: 1.6, heightDeg: 2.4 }), 'fits');
  assert.equal(fieldFit({ major: 178, minor: 70 }, FOV), 'larger');
  assert.equal(fieldFit({ major: 140, minor: 100 }, FOV), 'larger');
});

test('takes an object without a second size for round', () => {
  assert.equal(fieldFit({ major: 90, minor: null }, FOV), 'fits');
  assert.equal(fieldFit({ major: 120, minor: null }, FOV), 'larger');
});

test('says nothing without the size or the field', () => {
  assert.equal(fieldFit(null, FOV), null);
  assert.equal(fieldFit({ major: 10, minor: 5 }, null), null);
  assert.equal(fieldFit({ major: 10, minor: 5 }, { widthDeg: 2, heightDeg: NaN }), null);
});
