import test from 'node:test';
import assert from 'node:assert/strict';
import { definitionText, isFormula } from '../sequenceExpression.js';

test('an unset definition is empty, however the plugin says so', () => {
  for (const unset of ['NaN', '', null, undefined]) {
    assert.equal(definitionText(unset), '');
    assert.equal(isFormula(unset), false);
  }
});

test('a number is a value, 0 included', () => {
  assert.equal(definitionText('0'), '0');
  for (const number of ['0', '5', '-1.25']) assert.equal(isFormula(number), false);
});

test('formulas and texts are no numbers', () => {
  for (const formula of ['2 * 3', 'gain', "'abc'"]) assert.equal(isFormula(formula), true);
});
