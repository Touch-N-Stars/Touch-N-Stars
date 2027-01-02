import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedRange, formatAngle, isAdjusted, mechanicalTarget } from '../rotatorState.js';
import { canSetBrightness, coverActions, coverReached, coverState } from '../flatPanel.js';
import { formatReading, isOnOffPort, portDecimals, portStep } from '../switchPorts.js';

const range = (RangeType, RangeStartMechanicalPosition = 0) => ({
  RangeType,
  RangeStartMechanicalPosition,
});

test('the rotator goes where it is told on the whole circle', () => {
  assert.equal(allowedRange(range('FULL')), null);
  assert.equal(mechanicalTarget(270, range('FULL')), 270);
  assert.equal(mechanicalTarget(-10, undefined), 350);
  assert.equal(isAdjusted(360, range('FULL')), false);
});

test('outside its range the rotator shows the same frame elsewhere', () => {
  assert.equal(mechanicalTarget(270, range('HALF')), 90);
  assert.equal(mechanicalTarget(10, range('HALF', 270)), 10);
  assert.equal(mechanicalTarget(100, range('HALF', 270)), 280);
  // N.I.N.A.: + 270, + 180 and + 90 in the second, third and fourth quarter
  assert.deepEqual(
    [100, 200, 300].map((angle) => mechanicalTarget(angle, range('QUARTER'))),
    [10, 20, 30]
  );
  assert.equal(isAdjusted(270, range('HALF')), true);
  assert.equal(isAdjusted(90, range('HALF')), false);
  assert.deepEqual(allowedRange(range('HALF', 270)), { from: 270, to: 90 });
});

test('a position the rotator does not know has no text', () => {
  assert.equal(formatAngle('NaN'), null);
  assert.equal(formatAngle(0), '0.0°');
});

test('the cover offers the way it can go, and both when that is unknown', () => {
  const cover = (CoverState) => ({ SupportsOpenClose: true, CoverState });
  assert.equal(coverState({ CoverState: 'Open' }), null);
  assert.deepEqual(coverActions(cover('Open')), ['close']);
  assert.deepEqual(coverActions(cover('Closed')), ['open']);
  assert.deepEqual(coverActions(cover('Error')), ['open', 'close']);
  assert.equal(coverState(cover('Unknown')), 'unknown');
  assert.equal(coverReached('close', cover('Closed')), true);
  assert.equal(coverReached('open', cover('NeitherOpenNorClosed')), false);
});

test('the brightness needs the light, unless the panel has no switch for it', () => {
  assert.equal(canSetBrightness({ MaxBrightness: 255, SupportsOnOff: true }), false);
  assert.equal(canSetBrightness({ MaxBrightness: 255, SupportsOnOff: true, LightOn: true }), true);
  assert.equal(canSetBrightness({ MaxBrightness: 255, SupportsOnOff: false }), true);
  assert.equal(canSetBrightness({ MaxBrightness: 0, SupportsOnOff: false }), false);
});

test('a port from 0 to 1 with fine steps takes a value', () => {
  assert.equal(isOnOffPort({ Minimum: 0, Maximum: 1, StepSize: 1 }), true);
  assert.equal(isOnOffPort({ Maximum: 1 }), true);
  assert.equal(isOnOffPort({ Minimum: 0, Maximum: 1, StepSize: 0.1 }), false);
  assert.equal(isOnOffPort({ Minimum: 0, Maximum: 0.5, StepSize: 0.1 }), false);
  assert.equal(portDecimals({ StepSize: 0.1 }), 1);
  assert.equal(portDecimals({ StepSize: 1 }), 0);
  assert.equal(portDecimals({}), 2);
  assert.equal(portStep({ StepSize: 0 }), 1);
  assert.equal(formatReading(12.300000190734863), '12.3');
  assert.equal(formatReading('NaN'), '–');
});
