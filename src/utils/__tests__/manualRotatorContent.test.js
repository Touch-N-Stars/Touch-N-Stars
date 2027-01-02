import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dialPoint,
  isWpfRotatorContent,
  parseCultureInvariantNumber,
  rotationArc,
  toManualRotatorView,
} from '../manualRotatorContent.js';

const t = (key) => `t:${key}`;

test('WPF content keeps NINA texts and its own units', () => {
  const view = toManualRotatorView(
    {
      Text1: 'Current position',
      Text2: '12,5',
      Text3: '°',
      Text4: 'Target position',
      Text5: '97.25',
      Text6: '°',
      Text7: '84.75',
      Text8: '°',
      Text9: 'Rotate clockwise',
    },
    t
  );
  assert.equal(view.currentLabel, 'Current position');
  assert.equal(view.targetLabel, 'Target position');
  assert.equal(view.currentAngle, 12.5);
  assert.equal(view.targetAngle, 97.25);
  assert.equal(view.currentText, '12.5°');
  assert.equal(view.targetText, '97.25°');
  assert.equal(view.rotationText, '84.75°');
  assert.equal(view.direction, 'Rotate clockwise');
});

test('SignalR content uses translated labels, two decimals and a normalized target', () => {
  const view = toManualRotatorView(
    { Position: 10, AbsTargetPosition: 448, Rotation: '78', Direction: 'CounterClockwise' },
    t
  );
  assert.equal(view.currentLabel, 't:dialogs.manualRotator.currentPosition');
  assert.equal(view.targetLabel, 't:dialogs.manualRotator.targetPosition');
  assert.equal(view.currentText, '10.00°');
  assert.equal(view.targetAngle, 88);
  assert.equal(view.targetText, '88.00°');
  assert.equal(view.rotationText, '78.00°');
  assert.equal(view.direction, 'CounterClockwise');
});

test('SignalR content falls back to MechanicalPosition, TargetPosition and clockwise', () => {
  const view = toManualRotatorView({ MechanicalPosition: '5,5', TargetPosition: -30 }, t);
  assert.equal(view.currentAngle, 5.5);
  assert.equal(view.targetAngle, 330);
  assert.equal(view.rotationText, '0.00°');
  assert.equal(view.direction, 'Clockwise');
});

test('format detection needs both Text1 and Text2', () => {
  assert.equal(isWpfRotatorContent({ Text1: 'a', Text2: '1' }), true);
  assert.equal(isWpfRotatorContent({ Text1: 'a' }), false);
  assert.equal(isWpfRotatorContent(undefined), false);
});

test('culture-invariant parsing handles both decimal separators', () => {
  assert.equal(parseCultureInvariantNumber('1.234,5°'), 1234.5);
  assert.equal(parseCultureInvariantNumber('1,234.5'), 1234.5);
  assert.equal(parseCultureInvariantNumber('abc'), 0);
  assert.equal(parseCultureInvariantNumber(Number.NaN), 0);
});

const isClockwise = (arc) => arc.split(' ')[8] === '1';

test('the arc turns the way N.I.N.A. says, also with a reversed rotator', () => {
  // [from, to, reverse, clockwise], as measured on PINS with the manual rotator
  for (const [from, to, reverse, clockwise] of [
    [325, 0, false, true],
    [0, 325, false, false],
    [325, 0, true, false],
    [0, 325, true, true],
  ]) {
    assert.equal(
      isClockwise(rotationArc(from, to, reverse)),
      clockwise,
      `${from} ${to} ${reverse}`
    );
  }
});

test('the arc starts and ends where the lines of the dial point', () => {
  for (const reverse of [false, true]) {
    const parts = rotationArc(10, 80, reverse).split(' ').map(Number);
    const start = dialPoint(10, 50, reverse);
    const end = dialPoint(80, 50, reverse);
    assert.deepEqual([parts[1], parts[2], parts[9], parts[10]], [start.x, start.y, end.x, end.y]);
  }
});

test('a reversed dial is mirrored: 90° is on the left, 0° stays at the top', () => {
  assert.equal(Math.round(dialPoint(90, 70).x), 170);
  assert.equal(Math.round(dialPoint(90, 70, true).x), 30);
  assert.deepEqual(dialPoint(0, 70, true), dialPoint(0, 70));
});

test('nothing to turn draws no arc', () => {
  assert.equal(rotationArc(45, 45), '');
});
