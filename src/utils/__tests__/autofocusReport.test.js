import test from 'node:test';
import assert from 'node:assert/strict';
import { runFromReport } from '../autofocusReport.js';

const report = (changes) => ({
  Timestamp: '2026-12-23T23:24:36+01:00',
  Filter: 'L',
  Temperature: 6,
  Fitting: 'HYPERBOLIC',
  Duration: '00:01:25.65',
  InitialFocusPoint: { Position: 25000, Value: 1.4 },
  CalculatedFocusPoint: { Position: 25000.4, Value: 1.4 },
  MeasurePoints: [
    { Position: 25010, Value: 2, Error: 0.1 },
    { Position: 24990, Value: 2, Error: 'NaN' },
  ],
  Intersections: { HyperbolicMinimum: { Position: 25000, Value: 1.4 } },
  Fittings: {},
  RSquares: { Hyperbolic: 0.99, Quadratic: 'NaN' },
  ...changes,
});
const ends = (curve) => curve.Points.filter((_, i, all) => i === 0 || i === all.length - 1);

test('reads the hyperbola of Hocus Focus and of N.I.N.A.', () => {
  const formulas = [
    'y = 1.4/10 * √((x - 25000)² + 10²) + 0.053',
    'y = 1.4 * cosh(asinh((25000 - x) / 10))',
  ];
  for (const Hyperbolic of formulas) {
    const run = runFromReport(report({ Fittings: { Hyperbolic } }));
    const [first, last] = ends(run.Curves.Hyperbolic);
    assert.equal(first[0], 24990);
    assert.ok(Math.abs(first[1] - 1.4 * Math.SQRT2) < 1e-9);
    assert.ok(Math.abs(last[1] - first[1]) < 1e-9);
  }
});

test('draws the parabola and the trend lines only where they were fitted', () => {
  const run = runFromReport(
    report({
      Fitting: 'TRENDPARABOLIC',
      Intersections: {
        QuadraticMinimum: { Position: 25000, Value: 1 },
        TrendLineIntersection: { Position: 25000, Value: 1 },
      },
      Fittings: {
        Quadratic: 'y = 1E-02 * x^2 + -500 * x + 6250001',
        LeftTrend: 'y = -0.1 * x + 2501',
        RightTrend: 'y = 0.1 * x + -2499',
      },
    })
  );
  assert.equal(run.Curves.Hyperbolic, undefined);
  assert.deepEqual(
    ends(run.Curves.Quadratic).map(([, y]) => y),
    [2, 2]
  );
  assert.deepEqual(run.Curves.Trendlines.Left[0], [24990, 2]);
  assert.deepEqual(run.Curves.Trendlines.Right[0], [25010, 2]);
});

test('takes over the values, sorts the points and leaves out what is no number', () => {
  const run = runFromReport(report());
  assert.deepEqual(
    run.Points.map((point) => [point.Position, point.Error]),
    [
      [24990, null],
      [25010, 0.1],
    ]
  );
  assert.equal(run.FinalFocuserPosition, 25000);
  assert.equal(run.DurationSeconds, 85);
  assert.deepEqual(run.Curves, {});
});

test('is null without points', () => {
  assert.equal(runFromReport(null), null);
  assert.equal(runFromReport({ MeasurePoints: [] }), null);
});
