import test from 'node:test';
import assert from 'node:assert/strict';
import { measurementPercent, offsetTable } from '@/utils/filterOffsets';

const filters = [
  { Name: 'L', Position: 0, FocusOffset: 100 },
  { Name: 'R', Position: 1, FocusOffset: 105 },
  { Name: 'Ha', Position: 2, FocusOffset: 120 },
];
const result = {
  OldOffsets: [
    { Position: 0, FocusOffset: 100 },
    { Position: 1, FocusOffset: 105 },
  ],
  NewOffsets: [
    { Position: 0, FocusOffset: 0 },
    { Position: 1, FocusOffset: 8 },
  ],
};
const offsets = (table) => table.map(({ FocusOffset }) => FocusOffset);

test('a filter that was not measured keeps its distance to the base filter', () => {
  const table = offsetTable(filters, result, null);
  assert.deepEqual(offsets(table), [0, 8, 20]);
  assert.deepEqual(
    table.map(({ measured }) => measured),
    [true, true, false]
  );
});

test('the autofocus filter gets 0, also one that was not measured', () => {
  assert.deepEqual(offsets(offsetTable(filters, result, 1)), [-8, 0, 12]);
  assert.deepEqual(offsets(offsetTable(filters, result, 2)), [-20, -12, 0]);
});

test('a filter whose autofocus always failed does not count as measured', () => {
  const failed = structuredClone(result);
  failed.NewOffsets[1] = { Position: 1, FocusOffset: 5, Measured: false };
  assert.equal(offsetTable(filters, failed, null)[1].measured, false);
});

test('the progress counts only what is through', () => {
  const at = (CurrentLoop, CurrentFilterIndex) =>
    measurementPercent({ CurrentLoop, CurrentFilterIndex, TotalLoops: 2, TotalFilters: 5 });
  assert.equal(at(0, 0), 0);
  assert.equal(at(1, 1), 0);
  assert.equal(at(2, 1), 50);
  assert.equal(at(2, 5), 90);
});
