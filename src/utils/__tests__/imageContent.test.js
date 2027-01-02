import test from 'node:test';
import assert from 'node:assert/strict';
import { pixelsHaveContent } from '../imageContent.js';

const image = (...colors) => colors.flatMap((color) => [...color, 255]);

test('a plain image is empty, whatever its color', () => {
  for (const color of [
    [0, 0, 0],
    [255, 255, 255],
    [40, 60, 80],
  ]) {
    assert.equal(pixelsHaveContent(image(color, color, color)), false);
  }
});

test('JPEG noise on a plain image is no content', () => {
  assert.equal(pixelsHaveContent(image([255, 255, 255], [252, 254, 253])), false);
});

test('a single brighter spot is content, in one channel too', () => {
  assert.equal(pixelsHaveContent(image([0, 0, 0], [0, 0, 0], [60, 60, 60])), true);
  assert.equal(pixelsHaveContent(image([10, 10, 10], [10, 10, 30])), true);
});
