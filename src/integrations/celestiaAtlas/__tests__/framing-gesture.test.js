import test from 'node:test';
import assert from 'node:assert/strict';
import { alignViewToHorizon, projectEquatorial } from '@acocalypso/celestia-atlas';
import { createFramingGesture, pointOnSky } from '../framingGesture.js';

test('a map press round trips through the mirrored horizontal projection near RA zero', () => {
  const view = { center: { raDeg: 0.1, decDeg: 72, frame: 'ICRS' }, fovDeg: 12 };
  const observer = { latitudeDeg: 50, longitudeDeg: 10, elevationM: 0 };
  const utcMs = Date.UTC(2026, 1, 1);
  const rect = { left: 20, top: 80, width: 390, height: 700 };
  const state = { view, observer, utcMs, coordinateMode: 'horizontal' };
  const center = pointOnSky(state, rect, 100, 310);
  const point = projectEquatorial(center, alignViewToHorizon(view, observer, utcMs), 390, 700);
  assert.ok(Math.abs(point.x - 80) < 1e-8);
  assert.ok(Math.abs(point.y - 230) < 1e-8);
  assert.equal(pointOnSky(state, { ...rect, width: 0 }, 100, 310), null);
});

test('hold activates once at 600 ms and ignores finger drift until release', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const hits = [];
  const gesture = createFramingGesture(
    () => {},
    (point) => hits.push(point)
  );
  const e = { pointerId: 1, button: 0, clientX: 5, clientY: 9 };
  gesture.down(e);
  gesture.move({ ...e, clientX: 12 });
  t.mock.timers.tick(599);
  assert.deepEqual(hits, []);
  t.mock.timers.tick(1);
  const stopPropagation = t.mock.fn();
  gesture.move({ ...e, stopPropagation });
  assert.equal(stopPropagation.mock.callCount(), 1);
  gesture.end(e);
  t.mock.timers.tick(1000);
  assert.deepEqual(hits, [{ x: 5, y: 9 }]);
});

test('tap, drag, pinch, cancellation and hiding the viewer disarm a pending hold', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const e = { pointerId: 1, button: 0, clientX: 0, clientY: 0 };
  for (const interrupt of [
    (g) => g.end(e),
    (g) => g.move({ ...e, clientX: 8 }),
    (g) => {
      g.down({ ...e, pointerId: 2 });
      g.end({ ...e, pointerId: 2 });
    },
    (g) => g.reset(),
  ]) {
    const gesture = createFramingGesture(
      () => {},
      () => assert.fail('unexpected activation')
    );
    gesture.down(e);
    interrupt(gesture);
    t.mock.timers.tick(700);
  }
});
