import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createAtlasTarget, framingFovDeg } from '../handoff.js';

test('hands over name, J2000 coordinates and position angle in degrees', () => {
  assert.deepEqual(
    createAtlasTarget({ name: ' M 31 ', raDeg: 10.684, decDeg: 41.269, positionAngle: 35.5 }),
    {
      name: 'M 31',
      coordinates: { raDeg: 10.684, decDeg: 41.269, frame: 'J2000' },
      positionAngle: 35.5,
      mosaic: null,
    }
  );
});

test('wraps right ascension at 0 and 360 degrees', () => {
  const ra = (raDeg) => createAtlasTarget({ raDeg, decDeg: 0 }).coordinates.raDeg;
  assert.equal(ra(360), 0);
  assert.equal(ra(0), 0);
  assert.equal(ra(359.999), 359.999);
  assert.ok(Math.abs(ra(-0.5) - 359.5) < 1e-9);
  assert.ok(Math.abs(ra(365) - 5) < 1e-9);
});

test('accepts negative declinations and both poles', () => {
  for (const decDeg of [-0.01, -69.75, -90, 90]) {
    assert.equal(createAtlasTarget({ raDeg: 80, decDeg }).coordinates.decDeg, decDeg);
  }
});

test('keeps a rotation of 0 apart from a missing one', () => {
  const angle = (positionAngle) =>
    createAtlasTarget({ raDeg: 1, decDeg: 1, positionAngle }).positionAngle;
  assert.equal(angle(0), 0);
  assert.equal(angle(undefined), null);
  assert.equal(angle(null), null);
  assert.equal(angle(360), 0);
  assert.equal(angle(-90), 270);
  assert.equal(angle(NaN), null);
});

test('refuses targets without usable coordinates', () => {
  for (const [raDeg, decDeg] of [
    [undefined, 1],
    [1, undefined],
    [null, null],
    [NaN, 1],
    [1, 90.1],
    [1, -91],
    ['10', 1],
  ]) {
    assert.equal(createAtlasTarget({ name: 'x', raDeg, decDeg }), null);
  }
});

test('names a target without a name after its coordinates', () => {
  for (const name of [undefined, null, '', '  ']) {
    assert.match(createAtlasTarget({ name, raDeg: 15, decDeg: -5 }).name, /^RA .*1.* Dec -/);
  }
});

test('hands over a complete mosaic and drops an unusable one', () => {
  const mosaic = (value) => createAtlasTarget({ raDeg: 1, decDeg: 1, mosaic: value }).mosaic;
  assert.deepEqual(mosaic({ columns: 3, rows: 1, overlapPercent: 15, preserveAlignment: false }), {
    columns: 3,
    rows: 1,
    overlapPercent: 15,
    preserveAlignment: false,
  });
  assert.equal(mosaic({ columns: 2, rows: 2, overlapPercent: 80 }).overlapPercent, 50);
  assert.equal(mosaic({ columns: 2, rows: 2 }).preserveAlignment, true);
  assert.equal(mosaic({ columns: 0, rows: 2 }), null);
  assert.equal(mosaic({ columns: 2.5, rows: 2 }), null);
  assert.equal(mosaic(null), null);
});

test('zooms so that the whole field fits, turned or as a mosaic', () => {
  const cameraFov = { widthDeg: 2, heightDeg: 1.5 };
  const phone = { width: 390, height: 844 };
  const single = framingFovDeg({ cameraFov, ...phone });
  assert.ok(single > Math.hypot(2, 1.5), 'the diagonal fits across the screen');
  assert.ok(single < 15);

  const mosaic = { columns: 3, rows: 2, overlapPercent: 10 };
  assert.ok(framingFovDeg({ cameraFov, mosaic, ...phone }) > single * 2);
  // A phone held sideways has little height, so more sky has to go across the width.
  assert.ok(framingFovDeg({ cameraFov, width: 844, height: 390 }) > single);
  assert.ok(framingFovDeg({ cameraFov: { widthDeg: 90, heightDeg: 90 }, ...phone }) <= 120);
});

test('keeps the turned frame clear of controls that were measured', () => {
  const cameraFov = { widthDeg: 2, heightDeg: 1.5 };
  // Sky of a 320x568 phone in the editor and of larger ones, with the room around its centre
  for (const [width, height, free] of [
    [320, 396, 102],
    [360, 501, 156],
    [812, 358, 90],
    [473, 146, 37],
  ]) {
    const fov = framingFovDeg({ cameraFov, width, height, free });
    const tan = (deg) => Math.tan((deg * Math.PI) / 180);
    const cornerPx = ((width / 2) * tan(Math.hypot(2, 1.5) / 2)) / tan(fov / 2);
    assert.ok(cornerPx <= Math.min(free, width / 2), `${width}x${height}: ${cornerPx} px`);
    assert.ok(cornerPx >= Math.min(free, width / 2) - 10, 'and uses the room there is');
  }
  // A bar that leaves no room at all must not zoom out for ever
  assert.ok(framingFovDeg({ cameraFov, width: 320, height: 464, free: -20 }) < 15);
});

test('takes a small phone held upright for what it is', () => {
  const cameraFov = { widthDeg: 2, heightDeg: 1.5 };
  // Its sky is lower than 480 px as well, but the controls are those of a phone held upright.
  assert.ok(
    framingFovDeg({ cameraFov, width: 320, height: 464 }) >
      framingFovDeg({ cameraFov, width: 320, height: 464, free: 144 })
  );
});

test('leaves the zoom alone without a camera field or a visible canvas', () => {
  assert.equal(framingFovDeg({ cameraFov: null, width: 390, height: 844 }), undefined);
  assert.equal(
    framingFovDeg({ cameraFov: { widthDeg: 2, heightDeg: 1 }, width: 0, height: 0 }),
    undefined
  );
});

test('only the navigation leads to the framing assistant', async () => {
  const root = new URL('../../../', import.meta.url);
  const files = (await readdir(root, { recursive: true })).filter(
    (file) => /\.(vue|js)$/.test(file) && !file.includes('__tests__')
  );
  const linking = [];
  for (const file of files) {
    const source = await readFile(new URL(file.replaceAll('\\', '/'), root), 'utf8');
    if (/(push|replace)\(\s*['"`]\/framing|to="\/framing|path:\s*'\/framing'/.test(source)) {
      linking.push(file.replaceAll('\\', '/'));
    }
  }
  assert.deepEqual(linking.sort(), ['components/NavigationComp.vue', 'router/index.js']);
});
