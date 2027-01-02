import test from 'node:test';
import assert from 'node:assert/strict';
import {
  binningsDiffer,
  cleanFilterName,
  filterEntries,
  formatOffset,
  hasOwnExposure,
  swappedPosition,
  swapWrites,
} from '../filterList.js';

test('filters stand in the order of the wheel and keep their place in the profile', () => {
  const entries = filterEntries([
    { Name: 'Ha', Position: 1 },
    { Name: 'L', Position: 0 },
    // Twice the same name and position: each still leads to its own entry
    { Name: 'Ha', Position: 1 },
  ]);
  assert.deepEqual(
    entries.map(({ filter, index }) => [filter.Name, index]),
    [
      ['L', 1],
      ['Ha', 0],
      ['Ha', 2],
    ]
  );
  assert.deepEqual(filterEntries(undefined), []);
});

test('an offset carries its sign', () => {
  assert.deepEqual([12, -35, 0, undefined].map(formatOffset), ['+12', '−35', '0', '0']);
});

test('-1 stands for the general exposure time, 0 is a time', () => {
  assert.equal(hasOwnExposure({ AutoFocusExposureTime: -1 }), false);
  assert.equal(hasOwnExposure({}), false);
  assert.equal(hasOwnExposure({ AutoFocusExposureTime: 0 }), true);
});

test('names keep dots, brackets and other scripts, but nothing that breaks a file name', () => {
  assert.equal(cleanFilterName('Ha 3.5nm (Antlia)'), 'Ha 3.5nm (Antlia)');
  assert.equal(cleanFilterName('Фільтр 滤镜 é'), 'Фільтр 滤镜 é');
  assert.equal(cleanFilterName('S/II:"7"*?'), 'SII7');
});

test('two filters swap everything but their position and binning', () => {
  const filters = [
    {
      Name: 'L',
      Position: 0,
      FocusOffset: 0,
      AutoFocusBinning: { X: 1, Y: 1 },
      FlatWizardFilterSettings: { MinFlatExposureTime: 1, MaxFlatExposureTime: 5, Gain: -1 },
    },
    {
      Name: 'Ha',
      Position: 1,
      FocusOffset: 12,
      AutoFocusBinning: { X: 2, Y: 2 },
      FlatWizardFilterSettings: { MinFlatExposureTime: 10, MaxFlatExposureTime: 60, Gain: -1 },
    },
  ];
  const writes = swapWrites(filters, 0, 1);
  const base = 'FilterWheelSettings-FilterWheelFilters';
  assert.deepEqual(
    writes.map(({ path, value, previous }) => [path.slice(base.length + 1), value, previous]),
    [
      ['0-Name', 'Ha', 'L'],
      ['1-Name', 'L', 'Ha'],
      ['0-FocusOffset', 12, 0],
      ['1-FocusOffset', 0, 12],
      // The minimum first, N.I.N.A. raises a maximum that is below it
      ['0-FlatWizardFilterSettings-MinFlatExposureTime', 10, 1],
      ['1-FlatWizardFilterSettings-MinFlatExposureTime', 1, 10],
      ['0-FlatWizardFilterSettings-MaxFlatExposureTime', 60, 5],
      ['1-FlatWizardFilterSettings-MaxFlatExposureTime', 5, 60],
    ]
  );
  assert.equal(binningsDiffer(...filters), true);
  assert.equal(binningsDiffer(filters[0], filters[0]), false);
});

test('what points to a swapped filter follows it', () => {
  assert.deepEqual(
    [0, 1, 2, -1].map((position) => swappedPosition(position, 0, 2)),
    [2, 1, 0, -1]
  );
});
