import test from 'node:test';
import assert from 'node:assert/strict';
import { correction } from '../tppaReadout.js';
import {
  extendTrail,
  newTppaRun,
  nextTppaRun,
  targetPosition,
  targetRadius,
  TARGET_RINGS,
} from '../tppaRun.js';

const CAPTURE = 'Capturing new image to solve...';
const SOLVE = 'Solving image...';
const RETRY = 'Plate solve failed. Retrying... 0 s / 1 s';
const turn = (degrees) => `Move mount along RA axis! ${degrees}°/10°`;

function play(lines, { blind = false, run = newTppaRun() } = {}) {
  return lines.reduce((state, line) => {
    const [Status, Progress] = Array.isArray(line) ? line : [line, -1];
    return nextTppaRun(state, { Status, Progress }, blind);
  }, run);
}
const pointsOf = (lines, options) =>
  lines.map((_, index) => play(lines.slice(0, index + 1), options).point);

test('the points of an automatic run, as PINS reports it', () => {
  const lines = [
    CAPTURE,
    SOLVE,
    '',
    ['Moving to next point', 0],
    ['Moving to next point', 0.5],
    ['Settling 0 s / 5 s', 0.02],
    CAPTURE,
    RETRY,
    CAPTURE,
    SOLVE,
    ['Moving to next point', 0],
    CAPTURE,
    'Calculating Error',
  ];
  assert.deepEqual(pointsOf(lines), [1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3]);
  assert.equal(play(lines.slice(0, 5)).progress, 0.5);
  assert.equal(play(lines.slice(0, 7)).progress, null);
});

test('by hand with a mount: how far, then stop, then hold still', () => {
  const lines = [CAPTURE, SOLVE, turn(0), turn('3,5')];
  const turning = play(lines);
  assert.deepEqual([turning.point, turning.turned, turning.turnTarget], [2, 3.5, 10]);
  assert.equal(turning.progress, 0.35);

  const enough = play([...lines, 'Moved far enough. Stop axis rotation now!']);
  assert.deepEqual([enough.step, enough.turned], ['turnedEnough', 10]);
  assert.equal(play([...lines, 'Settling 1 s / 5 s']).turned, null);
  assert.equal(play([...lines, 'Settling 1 s / 5 s', CAPTURE, SOLVE, turn(0)]).point, 3);
});

test('by hand without a mount: a picture after each piece, two in a row are the next point', () => {
  const first = [CAPTURE, SOLVE, CAPTURE, SOLVE, turn(0), CAPTURE, SOLVE, turn(4)];
  assert.equal(play(first, { blind: true }).point, 2);
  assert.equal(play(first, { blind: true }).turned, 4);

  // A failed picture is taken again, that is no further one
  const retried = [...first, CAPTURE, RETRY, CAPTURE, SOLVE, turn(6)];
  assert.equal(play(retried, { blind: true }).point, 2);

  const second = [...retried, CAPTURE, SOLVE, CAPTURE];
  assert.deepEqual(
    [play(second, { blind: true }).point, play(second, { blind: true }).turned],
    [3, 0]
  );
  const third = [...second, SOLVE, turn(2), CAPTURE, SOLVE, 'Waiting for things to settle. 1 s'];
  assert.deepEqual(
    [play(third, { blind: true }).point, play(third, { blind: true }).turned],
    [3, null]
  );
});

test('a run joined later has no number, unknown lines change nothing', () => {
  assert.equal(play([SOLVE, turn(1)], { run: newTppaRun(false) }).point, null);
  const run = play([CAPTURE]);
  assert.equal(nextTppaRun(run, { Status: 'Something new' }), run);
});

test('the arrows lead from the dot to the center, in both hemispheres', () => {
  for (const southern of [false, true]) {
    for (const azimuthDeg of [0.2, -0.2]) {
      for (const altitudeDeg of [0.1, -0.1]) {
        const { x, y } = targetPosition({ azimuthDeg, altitudeDeg }, southern);
        const { altitude, azimuth } = correction({ azimuthDeg, altitudeDeg }, southern);
        assert.equal(azimuth, x > 0 ? 'left' : 'right');
        assert.equal(altitude, y > 0 ? 'up' : 'down');
      }
    }
  }
});

test('the target stays readable from far off to the goal', () => {
  const radii = TARGET_RINGS.map(targetRadius);
  assert.ok(radii[0] > 0.12 && radii.every((radius, i) => !i || radius - radii[i - 1] > 0.15));
  assert.equal(targetRadius(600), 1);
  assert.deepEqual(targetPosition({ azimuthDeg: 0, altitudeDeg: 0 }), { x: 0, y: 0 });
});

test('the way keeps its start and drops what nobody could tell apart', () => {
  const at = (azimuthDeg) => ({ azimuthDeg, altitudeDeg: 0 });
  assert.equal(extendTrail([at(1)], at(1.001)).length, 1);
  let trail = [];
  for (let i = 0; i < 100; i++) trail = extendTrail(trail, at(i % 2 ? 1 : 0.1));
  assert.equal(trail.length, 40);
  assert.equal(trail[0].azimuthDeg, 0.1);
});
