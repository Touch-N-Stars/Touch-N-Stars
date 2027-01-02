import test from 'node:test';
import assert from 'node:assert/strict';
import { guiderActions, isGuidingActive } from '../guiderActions.js';

const NATIVE = ['loop', 'resume', 'pause', 'dither', 'mark', 'calibrate', 'clearCalibration'];
const native = (state, extra) => guiderActions({ state, supports: NATIVE, ...extra });

test('a stopped guider starts, and says so when it calibrates first', () => {
  assert.deepEqual(native('Stopped').main, ['start', 'loop']);
  assert.deepEqual(native('Stopped').more, ['calibrate', 'clearCalibration']);
  const uncalibrated = native('Stopped', { isCalibrated: false });
  assert.deepEqual(uncalibrated.main, ['calibrate', 'loop']);
  assert.deepEqual(uncalibrated.more, []);
});

test('while it guides the stop is the only button of the bar', () => {
  assert.deepEqual(native('Guiding'), { main: ['stop'], more: ['dither', 'pause', 'mark'] });
  assert.deepEqual(native('LostLock'), { main: ['stop'], more: ['mark'] });
  assert.deepEqual(native('Calibrating').main, ['stop']);
});

test('a pause can be ended both ways', () => {
  assert.deepEqual(native('Paused').main, ['resume', 'stop']);
});

test('pictures without guiding can be stopped or guided on', () => {
  assert.deepEqual(native('Looping').main, ['start', 'stop']);
});

test('the slew to the calibration position can only be stopped', () => {
  assert.deepEqual(native('Stopped', { calibrationSlew: true }), { main: ['stop'], more: [] });
});

test('a guider offers only what it has, and a stop when its state is not known', () => {
  assert.deepEqual(guiderActions({ state: 'Stopped', supports: ['calibrate'] }), {
    main: ['start'],
    more: ['calibrate'],
  });
  assert.deepEqual(guiderActions({ state: undefined, supports: [] }).main, ['start', 'stop']);
  assert.deepEqual(guiderActions({ state: 'Paused', supports: [] }).main, ['stop']);
});

test('PHD2 finds a star only while it takes pictures', () => {
  const supports = ['loop', 'findStar', 'star', 'calibrationAssistant', 'calibrationData'];
  assert.deepEqual(guiderActions({ state: 'Looping', supports }).more, [
    'findStar',
    'star',
    'calibrationAssistant',
    'calibrationData',
  ]);
  assert.deepEqual(guiderActions({ state: 'Guiding', supports }).more, ['star', 'calibrationData']);
});

test('only guiding counts as active', () => {
  assert.equal(isGuidingActive('Paused'), true);
  assert.equal(isGuidingActive('Looping'), false);
  assert.equal(isGuidingActive(undefined), false);
});
