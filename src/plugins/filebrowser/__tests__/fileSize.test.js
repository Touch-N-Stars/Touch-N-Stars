import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFileSize } from '../utils/fileSize.js';

test('sizes are given as on the package of a drive', () => {
  const cases = [
    [0, '0 B'],
    [999, '999 B'],
    [999_949, '999.9 KB'],
    [999_950, '1.0 MB'],
    [64_000_000_000, '64.0 GB'],
    [2_000_000_000_000, '2.0 TB'],
    [undefined, '—'],
  ];
  for (const [bytes, text] of cases) assert.equal(formatFileSize(bytes, 'en'), text);
  assert.equal(formatFileSize(1_500_000, 'de'), '1,5 MB');
});
