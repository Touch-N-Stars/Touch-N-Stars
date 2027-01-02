import test from 'node:test';
import assert from 'node:assert/strict';
import { exposureStops, gainStops } from '../captureStops.js';

const values = (stops) => stops.map(({ value }) => value);

test('every gain of the range has a stop, the round ones a number', () => {
  const stops = gainStops({ min: 0, max: 300, extra: 139 });
  assert.equal(stops.length, 301);
  assert.deepEqual(values(stops.filter(({ level }) => level === 2)).slice(0, 4), [0, 10, 20, 30]);
});

test('a wide range gets coarser stops, but keeps its ends and the current value', () => {
  const stops = values(gainStops({ min: 3, max: 6001, extra: 139 }));
  assert.ok(stops.length <= 604, `${stops.length} stops`);
  for (const value of [3, 139, 6001]) assert.ok(stops.includes(value), `${value} is a stop`);
  assert.deepEqual(
    [...stops].sort((a, b) => a - b),
    stops
  );
});

test('the gain list of a camera wins over its range', () => {
  assert.deepEqual(
    values(gainStops({ list: [400, 100, 200], min: 100, max: 6400 })),
    [100, 200, 400]
  );
});

test('a camera without a usable range offers the current value only', () => {
  assert.deepEqual(values(gainStops({ min: -1, max: -1, extra: 100 })), [100]);
  assert.deepEqual(values(gainStops({ min: 'NaN', max: 'NaN', extra: 0 })), [0]);
});

test('an own exposure time is sorted in, an empty field is not', () => {
  assert.ok(values(exposureStops(7)).join().includes('5,7,8'));
  assert.equal(exposureStops('').length, exposureStops(3).length);
});
