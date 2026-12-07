import test from 'node:test';
import assert from 'node:assert/strict';

const { filterTypes, groupTypes, OTHER_CATEGORY } = await import('@/utils/sequenceTypes');

const TYPES = [
  { Name: 'Take Exposure', Category: 'Camera', FullTypeName: 'a' },
  { Name: 'Cool Camera', Category: 'Camera', FullTypeName: 'b' },
  { Name: 'Slew', Category: 'Telescope', FullTypeName: 'c' },
  { Name: 'Plugin Thing', FullTypeName: 'd' },
];

test('filterTypes: matches name or category, case ignored; empty query keeps all', () => {
  assert.equal(filterTypes(TYPES, '').length, 4);
  assert.equal(filterTypes(TYPES, '  ').length, 4);
  assert.deepEqual(
    filterTypes(TYPES, 'CAMERA').map((t) => t.FullTypeName),
    ['a', 'b']
  );
  assert.deepEqual(
    filterTypes(TYPES, 'slew').map((t) => t.FullTypeName),
    ['c']
  );
  assert.deepEqual(filterTypes(undefined, 'x'), []);
});

test('groupTypes: by category in order of appearance, uncategorized last group', () => {
  const groups = groupTypes(TYPES);
  assert.deepEqual(Object.keys(groups), ['Camera', 'Telescope', OTHER_CATEGORY]);
  assert.equal(groups.Camera.length, 2);
});
