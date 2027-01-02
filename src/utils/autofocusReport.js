// N.I.N.A.'s autofocus report (focuser/last-af) in the shape of Hocus Focus' last run, so one chart
// and one list of values show both.

const NUMBER = '[+-]?\\d*\\.?\\d+(?:[eE][+-]?\\d+)?';
const CURVE_POINTS = 60;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const numberOrNull = (value) => (isNumber(value) ? value : null);

/** The minimum of a fit; N.I.N.A. reports 0/0 for one it did not make. */
function minimumOf(point) {
  return isNumber(point?.Position) && isNumber(point?.Value) && point.Position !== 0
    ? { Position: point.Position, Value: point.Value }
    : null;
}

function curve(minimum, shape, from, to) {
  const points = [];
  for (let i = 0; i <= CURVE_POINTS; i++) {
    const x = from + ((to - from) * i) / CURVE_POINTS;
    points.push([x, shape(x)]);
  }
  return { Points: points, Minimum: minimum };
}

// N.I.N.A.:     y = a * cosh(asinh((p - x) / b))
// Hocus Focus:  y = a/b * √((x - p)² + b²) + c
function hyperbola(formula, minimum) {
  const text = (formula ?? '').replace(/\s+/g, '');
  const nina = new RegExp(`y=(${NUMBER})\\*cosh\\(asinh\\(\\(${NUMBER}-x\\)/(${NUMBER})\\)\\)`);
  const hocus = new RegExp(`y=(${NUMBER})/(${NUMBER})\\*√`);
  const match = nina.exec(text) ?? hocus.exec(text);
  if (!match || !minimum) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!b) return null;
  // Through the exact minimum: the numbers of the formula are rounded
  return (x) => minimum.Value + a * (Math.sqrt(1 + ((x - minimum.Position) / b) ** 2) - 1);
}

function parabola(formula, minimum) {
  const match = new RegExp(`y=(${NUMBER})\\*x\\^2`).exec((formula ?? '').replace(/\s+/g, ''));
  const a = Number(match?.[1]);
  if (!a || !minimum) return null;
  return (x) => minimum.Value + a * (x - minimum.Position) ** 2;
}

function slopeOf(formula) {
  const match = new RegExp(`y=(${NUMBER})\\*x`).exec((formula ?? '').replace(/\s+/g, ''));
  return Number(match?.[1]) || null;
}

function line(slope, through, x) {
  const at = (position) => [position, through.Value + slope * (position - through.Position)];
  return [at(x), at(through.Position)];
}

// "00:01:27.4712114"
export function secondsOf(duration) {
  const match = /^(\d+):(\d+):(\d+)/.exec(duration ?? '');
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

/** @returns {object|null} the report like a response of /hocusfocus/autofocus/last-run */
export function runFromReport(report) {
  const points = (report?.MeasurePoints ?? [])
    .filter((point) => isNumber(point.Position) && isNumber(point.Value))
    .map((point) => ({
      Position: point.Position,
      HFR: point.Value,
      Error: numberOrNull(point.Error),
    }))
    .sort((a, b) => a.Position - b.Position);
  if (!points.length) return null;

  const from = points[0].Position;
  const to = points[points.length - 1].Position;
  const fitting = report.Fitting ?? '';
  const curves = {};

  if (fitting.includes('HYPERBOLIC')) {
    const minimum = minimumOf(report.Intersections?.HyperbolicMinimum);
    const shape = hyperbola(report.Fittings?.Hyperbolic, minimum);
    if (shape) {
      curves.Hyperbolic = {
        ...curve(minimum, shape, from, to),
        RSquared: report.RSquares?.Hyperbolic,
      };
    }
  }
  if (fitting.includes('PARABOLIC')) {
    const minimum = minimumOf(report.Intersections?.QuadraticMinimum);
    const shape = parabola(report.Fittings?.Quadratic, minimum);
    if (shape) {
      curves.Quadratic = {
        ...curve(minimum, shape, from, to),
        RSquared: report.RSquares?.Quadratic,
      };
    }
  }
  if (fitting.startsWith('TREND')) {
    const crossing = minimumOf(report.Intersections?.TrendLineIntersection);
    const left = slopeOf(report.Fittings?.LeftTrend);
    const right = slopeOf(report.Fittings?.RightTrend);
    if (crossing && left && right) {
      curves.Trendlines = {
        Left: line(left, crossing, from),
        Right: line(right, crossing, to),
        Intersection: crossing,
        LeftRSquared: report.RSquares?.LeftTrend,
        RightRSquared: report.RSquares?.RightTrend,
      };
    }
  }

  const final = minimumOf(report.CalculatedFocusPoint);
  return {
    Timestamp: report.Timestamp,
    Filter: report.Filter,
    Temperature: numberOrNull(report.Temperature),
    Method: report.Method,
    DurationSeconds: secondsOf(report.Duration),
    InitialFocuserPosition: numberOrNull(report.InitialFocusPoint?.Position),
    InitialHFR: report.InitialFocusPoint?.Value > 0 ? report.InitialFocusPoint.Value : null,
    FinalFocuserPosition: final ? Math.round(final.Position) : null,
    EstimatedFinalHFR: final?.Value ?? null,
    FinalFocusPoint: final,
    Points: points,
    Curves: curves,
  };
}
