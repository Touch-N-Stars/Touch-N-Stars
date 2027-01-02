import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arcsecondsOf,
  barLength,
  centeringAttempts,
  centeringPhase,
  centeringStatus,
  formatDistance,
} from '../centeringRun.js';

const separation = (distance) =>
  `RA: 00:00:01; Dec: 00° 00' 13"; Distance: ${distance}; Bearing: 145° 24' 20"`;

test('attempts of PINS carry the whole distance, not one axis', () => {
  const dialog = {
    slewAndCenter: {
      status: 'Exposing',
      measurements: [
        { time: '09:24:00', success: false, errorDistance: '--', rotation: '0.00' },
        {
          time: '09:24:20',
          success: true,
          errorDistance: separation(`00° 04' 12"`),
          rotation: '359.82',
        },
      ],
    },
  };
  assert.deepEqual(centeringAttempts(dialog), [
    { time: '09:24:00', solved: false, distance: null, angle: null },
    { time: '09:24:20', solved: true, distance: 252, angle: 0 },
  ]);
  assert.equal(centeringStatus(dialog), 'Exposing');
});

// The texts of a Windows N.I.N.A. 3 window: 13 details, the status, the headers, then the rows
function windowTexts({ status, rows }) {
  const details = Array.from({ length: 13 }, (_, index) => [`Label ${index}`, '--']).flat();
  details[3] = '16:41:41';
  const headers = ['Zeit', 'RA', 'Dec', 'Fehlerdistanz', 'RA Fehler', 'Dec Fehler', 'Rotation'];
  const texts = [...details, ...(status ? [status] : []), ...headers, ...rows.flat()];
  return Object.fromEntries(texts.map((text, index) => [`Text${index + 1}`, text]));
}
const failedRow = (time) => [time, '--', '--', '--', '-- (--)', '-- (--)', '0,00'];
const solvedRow = (time, distance) => [
  time,
  '16:41:36',
  `36° 27' 36"`,
  distance,
  '00:00:12 (3)',
  `00° 00' 13" (4)`,
  '12,60',
];

test('attempts of a Windows window are read in any language, with and without a status', () => {
  const rows = [solvedRow('09:26:10', `00° 00' 15"`), failedRow('09:25:39')];
  for (const status of ['Warten 01:59', '']) {
    const dialog = { Content: { ...windowTexts({ status, rows }), StatusMessage: 'Zeit' } };
    assert.deepEqual(centeringAttempts(dialog), [
      { time: '09:25:39', solved: false, distance: null, angle: null },
      { time: '09:26:10', solved: true, distance: 15, angle: 13 },
    ]);
    assert.equal(centeringStatus(dialog), status);
  }
});

test('a Windows window without attempts yet has none', () => {
  assert.deepEqual(centeringAttempts({ Content: windowTexts({ status: 'Slew', rows: [] }) }), []);
  assert.equal(centeringStatus({ Content: windowTexts({ status: 'Slew', rows: [] }) }), 'Slew');
  assert.equal(centeringStatus({ Content: windowTexts({ rows: [] }) }), '');
  assert.deepEqual(centeringAttempts({ Content: { Text1: 'Center RA' } }), []);
  assert.deepEqual(centeringAttempts(null), []);
});

const solved = (distance) => ({ solved: true, distance });
const unsolved = { solved: false, distance: null };
const phase = (attempts, more = {}) =>
  centeringPhase({ attempts, tolerance: 60, maxTries: 3, ended: null, resting: false, ...more });

test('the target is centered within the tolerance only, not with any solved picture', () => {
  assert.equal(phase([]), 'running');
  assert.equal(phase([solved(252)]), 'running');
  assert.equal(phase([solved(252)], { resting: true }), 'running');
  assert.equal(phase([solved(252), solved(60)]), 'done');
  assert.equal(phase([solved(20)], { ended: 'cancelled' }), 'done');
  assert.equal(phase([solved(252)], { ended: 'cancelled' }), 'cancelled');
});

test('it has failed once N.I.N.A. gives up', () => {
  assert.equal(phase([unsolved, unsolved]), 'running');
  assert.equal(phase([unsolved, unsolved, solved(252), unsolved]), 'running');
  assert.equal(phase([solved(252), unsolved, unsolved, unsolved]), 'failed');
  assert.equal(phase(Array(10).fill(solved(252))), 'failed');
  assert.equal(phase([], { ended: 'failed' }), 'failed');
});

test('a solve without a target is over when nothing follows', () => {
  assert.equal(phase([solved(null)]), 'running');
  assert.equal(phase([solved(null)], { resting: true }), 'solved');
});

test('bars shrink with the distance and leave the tolerance in view', () => {
  const scale = { tolerance: 60, largest: 7200 };
  const lengths = [7200, 252, 60, 15, 0].map((distance) => barLength(distance, scale));
  assert.equal(lengths[0], 1);
  assert.deepEqual(
    [...lengths].sort((a, b) => b - a),
    lengths
  );
  assert.ok(lengths[2] > 0.3 && lengths[2] < 0.8);
  assert.equal(lengths[4], 0.02);
  assert.ok(barLength(60, { tolerance: 60, largest: 10 }) < 0.8);
});

test('distances are written in the unit that fits', () => {
  assert.equal(arcsecondsOf(`01° 04' 12"`), 3852);
  assert.equal(arcsecondsOf('--'), null);
  assert.deepEqual([15, 60, 126, 252, 3900].map(formatDistance), [
    '15″',
    '1′',
    '2′ 06″',
    '4′ 12″',
    '1° 05′',
  ]);
});
