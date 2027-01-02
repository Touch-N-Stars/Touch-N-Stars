import test from 'node:test';
import assert from 'node:assert/strict';

const { solvedImagePoint } = await import('@/utils/solvedImage');

// One field of the sky simulator (3"/px at 1x1), also turned and mirrored. `cd` is the matrix ASTAP
// found for it, x to the right and y upwards; PositionAngle and Flipped are what N.I.N.A. makes of it.
const FIELDS = [
  {
    name: 'as taken',
    size: [2000, 1500],
    cd: [8.3332710127e-4, -1.471266e-6, -1.4883257e-6, -8.333279586e-4],
    PositionAngle: 180.102,
    Flipped: false,
  },
  {
    name: 'turned by 30°',
    size: [1400, 1000],
    cd: [7.2238432e-4, 4.1539113e-4, 4.153573e-4, -7.223993e-4],
    PositionAngle: 150.101,
    Flipped: false,
  },
  {
    name: 'turned by -70°',
    size: [1200, 1000],
    cd: [2.8357906e-4, -7.8354679e-4, -7.8359456e-4, -2.8364727e-4],
    PositionAngle: 250.104,
    Flipped: false,
  },
  {
    name: 'mirrored',
    size: [2000, 1500],
    cd: [-8.3332524e-4, -1.4758308e-6, 1.4877359e-6, -8.3331987e-4],
    PositionAngle: 180.102,
    Flipped: true,
  },
  {
    name: 'mirrored and turned by 30°',
    size: [1400, 1000],
    cd: [-7.2095544e-4, -4.1791688e-4, 4.1794474e-4, -7.2100317e-4],
    PositionAngle: 210.1,
    Flipped: true,
  },
];
const PIXSCALE = 3;
const rad = (deg) => (deg * Math.PI) / 180;

function vector(ra, dec) {
  return [
    Math.cos(rad(dec)) * Math.cos(rad(ra)),
    Math.cos(rad(dec)) * Math.sin(rad(ra)),
    Math.sin(rad(dec)),
  ];
}

// Where the matrix puts the pixel: the tangent plane spanned by east and north at the middle.
function skyVector([cd11, cd12, cd21, cd22], ra0, dec0, right, up) {
  const xi = rad(cd11 * right + cd12 * up);
  const eta = rad(cd21 * right + cd22 * up);
  const middle = vector(ra0, dec0);
  const east = [-Math.sin(rad(ra0)), Math.cos(rad(ra0)), 0];
  const north = vector(ra0, dec0 + 90);
  const v = middle.map((m, i) => m + xi * east[i] + eta * north[i]);
  return v.map((c) => c / Math.hypot(...v));
}

function arcsecApart(a, b) {
  return (Math.hypot(...a.map((c, i) => c - b[i])) * 180 * 3600) / Math.PI;
}

function solveOf(field, ra, dec, extra = {}) {
  const [width, height] = field.size;
  return {
    Coordinates: { RADegrees: ra, Dec: dec },
    PositionAngle: field.PositionAngle,
    Flipped: field.Flipped,
    Pixscale: PIXSCALE,
    Radius: ((Math.hypot(width, height) / 2) * PIXSCALE) / 3600,
    ...extra,
  };
}

const POINTS = [
  [0, 0],
  [0.4, 0],
  [0, 0.4],
  [0.45, 0.45],
  [-0.45, 0.3],
];

for (const field of FIELDS) {
  test(`solvedImagePoint: agrees with the solver's matrix, picture ${field.name}`, () => {
    const [width, height] = field.size;
    const shown = 0.2; // a phone shows the picture smaller
    for (const [ra, dec] of [
      [30, 42],
      [0.1, -30],
      [30, 88],
    ]) {
      for (const [fx, fy] of POINTS) {
        const point = solvedImagePoint(
          solveOf(field, ra, dec),
          { x: fx * width * shown, y: fy * height * shown },
          { width: width * shown, height: height * shown }
        );
        const expected = skyVector(field.cd, ra, dec, fx * width, -fy * height);
        const off = arcsecApart(vector(point.ra, point.dec), expected);
        // N.I.N.A. sends one angle and one scale for the matrix: a few arcseconds at the edge
        assert.ok(off < 10, `Dec ${dec}, point ${fx}/${fy}: ${off.toFixed(1)}" off`);
        assert.ok(point.ra >= 0 && point.ra < 360);
      }
    }
  });
}

test('solvedImagePoint: binning does not change the place, with or without a radius', () => {
  const field = FIELDS[0];
  const display = { width: 400, height: 300 };
  const offset = { x: 120, y: -70 };
  const at = (extra, camera) =>
    solvedImagePoint(solveOf(field, 30, 42, extra), offset, display, camera);
  const expected = at({});
  // The camera reports the unbinned sensor at 2x2 as well; the solver counts binned pixels.
  const cases = [
    at({ Pixscale: 6 }),
    at({ Radius: 0 }, { XSize: 2000, BinX: 1 }),
    at({ Radius: 'NaN', Pixscale: 6 }, { XSize: 2000, BinX: 2 }),
  ];
  for (const point of cases) {
    assert.ok(Math.abs(point.ra - expected.ra) < 1e-9);
    assert.ok(Math.abs(point.dec - expected.dec) < 1e-9);
  }
});

test('solvedImagePoint: nothing instead of a wrong place without a usable solution', () => {
  const display = { width: 400, height: 300 };
  const offset = { x: 1, y: 1 };
  assert.equal(solvedImagePoint(null, offset, display), null);
  assert.equal(solvedImagePoint({ Success: false }, offset, display), null);
  assert.equal(solvedImagePoint(solveOf(FIELDS[0], 30, 42), offset, { width: 0, height: 0 }), null);
  assert.equal(solvedImagePoint(solveOf(FIELDS[0], 30, 42, { Radius: 0 }), offset, display), null);
});
