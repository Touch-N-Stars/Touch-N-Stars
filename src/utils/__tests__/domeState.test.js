import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closingNeedsQuestion,
  domeAzimuth,
  followBlocker,
  hasStarted,
  shutterActions,
  shutterState,
} from '../domeState.js';

test('only an open shutter counts as open', () => {
  assert.equal(shutterState({ ShutterStatus: 'ShutterOpen' }), 'open');
  assert.equal(shutterState({ ShutterStatus: 'ShutterClosing' }), 'closing');
  assert.equal(shutterState({ ShutterStatus: 'ShutterError' }), 'error');
  assert.equal(shutterState({ ShutterStatus: 'ShutterNone' }), 'unknown');
  assert.equal(shutterState(undefined), 'unknown');
});

test('the shutter offers the way back, and both ways when its position is not known', () => {
  const actions = (ShutterStatus) => shutterActions({ CanSetShutter: true, ShutterStatus });
  assert.deepEqual(actions('ShutterOpen'), ['close']);
  assert.deepEqual(actions('ShutterClosed'), ['open']);
  assert.deepEqual(actions('ShutterOpening'), ['open']);
  assert.deepEqual(actions('ShutterClosing'), ['close']);
  assert.deepEqual(actions('ShutterError'), ['close', 'open']);
  assert.deepEqual(actions('ShutterNone'), ['close', 'open']);
  assert.deepEqual(shutterActions({ CanSetShutter: false, ShutterStatus: 'ShutterOpen' }), []);
});

test('following needs an open shutter and a mount', () => {
  const open = { ShutterStatus: 'ShutterOpen' };
  assert.equal(followBlocker(open, { Connected: true }), null);
  assert.equal(followBlocker(open, { Connected: false }), 'mount');
  assert.equal(followBlocker({ ShutterStatus: 'ShutterClosed' }, { Connected: true }), 'shutter');
  assert.equal(followBlocker(open, { Connected: true }, { DomeRadius_mm: 0 }), 'radius');
  assert.equal(followBlocker(open, { Connected: true }, { DomeRadius_mm: 2500 }), null);
});

test('closing asks only when nothing keeps the roof off the telescope', () => {
  const parked = { Connected: true, AtPark: true };
  const tracking = { Connected: true, AtPark: false };
  assert.equal(closingNeedsQuestion(parked, {}), false);
  assert.equal(closingNeedsQuestion(tracking, {}), true);
  assert.equal(closingNeedsQuestion({ Connected: false, AtPark: true }, {}), true);
  assert.equal(closingNeedsQuestion(tracking, undefined), true);
  assert.equal(closingNeedsQuestion(tracking, { ParkMountBeforeShutterMove: true }), false);
  assert.equal(closingNeedsQuestion(tracking, { RefuseUnsafeShutterMove: true }), false);
});

test('an azimuth the dome does not know is none', () => {
  assert.equal(domeAzimuth({ Azimuth: 0 }), 0);
  assert.equal(domeAzimuth({ Azimuth: 'NaN' }), null);
  assert.equal(domeAzimuth({}), null);
});

test('a command has started once the dome moves or is there', () => {
  assert.equal(hasStarted('open', { ShutterStatus: 'ShutterClosed' }), false);
  assert.equal(hasStarted('open', { ShutterStatus: 'ShutterOpening' }), true);
  assert.equal(hasStarted('close', { ShutterStatus: 'ShutterClosed' }), true);
  assert.equal(hasStarted('park', { AtPark: false, Slewing: false }), false);
  assert.equal(hasStarted('home', { Slewing: true }), true);
  assert.equal(hasStarted('slew', { Azimuth: 359.6 }, 0), true);
  assert.equal(hasStarted('slew', { Azimuth: 90 }, 180), false);
});
