import test from 'node:test';
import assert from 'node:assert/strict';
import { fromDecParts, signedDecDegrees } from '../declination.js';

test('the degrees carry the sign, also between 0 and -1', () => {
  assert.equal(signedDecDegrees({ NegativeDec: true, DecDegrees: 5 }), -5);
  assert.equal(signedDecDegrees({ NegativeDec: false, DecDegrees: -5 }), -5);
  assert.ok(Object.is(signedDecDegrees({ NegativeDec: true, DecDegrees: 0 }), -0));
  assert.ok(Object.is(signedDecDegrees({ NegativeDec: false, DecDegrees: 0 }), 0));
  assert.equal(signedDecDegrees({}), 0);
});

test('minutes and seconds go the way the degrees point', () => {
  assert.equal(fromDecParts(-0, 30, 0)[0], -0.5);
  assert.equal(fromDecParts(0, 30, 0)[0], 0.5);
  assert.equal(fromDecParts(-5, 23, 28)[0].toFixed(4), '-5.3911');
  assert.deepEqual(fromDecParts(-0, 30, 1.5)[1], {
    NegativeDec: true,
    DecDegrees: 0,
    DecMinutes: 30,
    DecSeconds: 1.5,
  });
});
