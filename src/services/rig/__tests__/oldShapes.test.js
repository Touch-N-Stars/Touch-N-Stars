// The lists of the v3 contract in the shapes the dialogs, toasts and the progress panel read. The
// expected texts are those of the hubs of PINS and of the plugin's old dialog list on NINA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';
import { fixture } from '../../../test-helpers/fakeRig.js';

installBrowserGlobals();
freshPinia();

const { toAutofocusRun, toDialog, toHistoryEntry, toMessageBox, toNotification, toProgress } =
  await import('../oldShapes.js');
const { toManualRotatorView } = await import('@/utils/manualRotatorContent');

const NINA = false;
const PINS = true;
const [solvingN, flipN, rotatorN, boxN] = fixture('topics/dialogs.open.nina.json');
const [solvingP, flipP, rotatorP, boxP] = fixture('topics/dialogs.open.pins.json');
const localTime = (iso) => new Date(iso).toTimeString().slice(0, 8);
const [FIRST, SECOND] = solvingN.plateSolving.solves.map(({ time }) => localTime(time));

test('every dialog keeps its type, title, ids and buttons', () => {
  for (const [dialog, isPINS] of [
    [solvingN, NINA],
    [flipP, PINS],
    [boxN, NINA],
  ]) {
    const shown = toDialog(dialog, isPINS);
    assert.deepEqual([shown.ContentType, shown.Title], [dialog.type, dialog.title]);
    assert.equal(shown.v3, dialog);
  }
});

test('plate solving on PINS: every error of the solve, as the hub sends it', () => {
  const second = {
    time: SECOND,
    success: true,
    errorDistance: `RA: 00:00:02; Dec: -00° 00' 09"; Distance: 00° 00' 37"; Bearing: 101° 15' 00"`,
    rotation: '12.50',
  };
  assert.deepEqual(toDialog(solvingP, PINS).slewAndCenter, {
    active: true,
    status: 'Solving',
    currentMeasurement: second,
    measurements: [{ time: FIRST, success: false, errorDistance: '--', rotation: '0.00' }, second],
  });
});

test('plate solving on NINA: only the error in right ascension', () => {
  const { currentMeasurement, measurements } = toDialog(solvingN, NINA).slewAndCenter;
  assert.deepEqual(currentMeasurement, {
    time: SECOND,
    success: true,
    errorDistance: '00:00:02',
    rotation: '12.50',
  });
  assert.equal(measurements.length, 2);
});

test('plate solving before the first solve, without a text and without an angle', () => {
  const nothing = { ...solvingN, text: undefined, plateSolving: { solves: [] } };
  const nina = toDialog(nothing, NINA).slewAndCenter;
  assert.deepEqual([nina.active, nina.status, nina.measurements], [true, '', []]);
  assert.equal(nina.currentMeasurement, null);
  assert.equal(toDialog(nothing, PINS).slewAndCenter.currentMeasurement, null);
  // The plugin could not read the details
  const unread = { ...solvingP, plateSolving: undefined };
  assert.deepEqual(toDialog(unread, PINS).slewAndCenter.measurements, []);
  const noAngle = { time: '2026-12-25T21:30:00Z', success: false };
  const { slewAndCenter } = toDialog({ ...solvingN, plateSolving: { solves: [noAngle] } }, NINA);
  assert.equal(slewAndCenter.currentMeasurement.rotation, null);
});

test('values that are no numbers come as text and break nothing', () => {
  const solve = { time: 0, raError: 'NaN', decError: 'Infinity', distance: 1, bearing: 'NaN' };
  const plateSolving = { solves: [{ ...solve, rotation: 'NaN' }] };
  for (const isPINS of [NINA, PINS]) {
    const { errorDistance, rotation } = toDialog({ ...solvingP, plateSolving }, isPINS)
      .slewAndCenter.currentMeasurement;
    assert.deepEqual([errorDistance, rotation], ['--', null]);
    const unknown = { position: 'NaN', targetPosition: 'NaN', rotation: 'Infinity' };
    const manualRotator = { ...rotatorN.manualRotator, ...unknown };
    const view = toManualRotatorView(
      toDialog({ ...rotatorN, manualRotator }, isPINS).Content,
      (key) => key
    );
    assert.deepEqual(
      [view.currentAngle, view.targetAngle, parseFloat(view.rotationText)],
      [0, 0, 0]
    );
  }
});

test('angles: sign, carry over and large values', () => {
  const errorOf = (raError, bearing) => {
    const solve = { time: 0, raError, decError: 0, distance: 0, bearing };
    const dialog = { ...solvingP, plateSolving: { solves: [solve] } };
    return toDialog(dialog, PINS).slewAndCenter.currentMeasurement.errorDistance;
  };
  assert.match(errorOf(-15 * 3661, -0.5), /^RA: -01:01:01; .*Bearing: -00° 30' 00"$/);
  assert.match(errorOf(15 * 59.7, 179.99999), /^RA: 00:01:00; .*Bearing: 180° 00' 00"$/);
});

test('meridian flip: the steps on both, the countdown where it is shown today', () => {
  for (const [dialog, isPINS, content] of [
    [flipN, NINA, { RemainingTime: '00:01:30' }],
    [flipP, PINS, { Message: 'Waiting' }],
  ]) {
    const shown = toDialog(dialog, isPINS);
    assert.deepEqual(shown.meridianFlip, { steps: dialog.meridianFlip.steps });
    assert.deepEqual(shown.Content, content);
  }
});

test('manual rotator: the numbers look as they do today', () => {
  const view = (dialog, isPINS, changes) => {
    const manualRotator = { ...dialog.manualRotator, ...changes };
    return toManualRotatorView(
      toDialog({ ...dialog, manualRotator }, isPINS).Content,
      (key) => key
    );
  };
  const nina = view(rotatorN, NINA, { position: 0, rotation: 35.456 });
  assert.deepEqual(
    [nina.currentText, nina.targetText, nina.rotationText, nina.direction],
    ['0°', '45°', '35.46°', 'Clockwise']
  );
  assert.deepEqual([nina.currentAngle, nina.targetAngle], [0, 45]);
  assert.ok(nina.currentLabel && nina.targetLabel && nina.currentLabel !== nina.targetLabel);
  const pins = view(rotatorP, PINS, { targetPosition: 448 });
  assert.deepEqual(
    [pins.currentText, pins.targetText, pins.rotationText, pins.direction],
    ['10.00°', '88.00°', '35.00°', 'Clockwise']
  );
});

test('any other dialog shows its text', () => {
  assert.deepEqual(toDialog(boxN, NINA).Content, { Message: 'Continue the sequence?' });
  assert.deepEqual(toMessageBox(boxP), {
    id: boxP.id,
    title: 'Meridian Flip',
    text: 'Continue the sequence?',
    v3: boxP,
  });
});

test('messages become the notifications of the hub', () => {
  assert.deepEqual(fixture('topics/messages.open.pins.json').map(toNotification), [
    { type: 0, title: undefined, message: 'Sequence started', lifetimeMs: 5000 },
    { type: 1, title: 'Autofocus', message: 'Finished at 12000', lifetimeMs: 5000 },
    { type: 2, title: undefined, message: 'Guide star lost', lifetimeMs: 10000 },
    { type: 3, title: undefined, message: 'Failed to download image', lifetimeMs: 86400000 },
  ]);
});

test('progress: a line keeps its slot, without a value there is no bar', () => {
  const [imaging, flip] = fixture('topics/progress.open.pins.json').map(toProgress);
  assert.deepEqual(imaging, {
    source: 'Imaging',
    timestamp: new Date('2026-12-25T21:33:00Z'),
    fromV3: true,
    status: 'Exposing',
    progress: 12,
    maxProgress: 300,
    status3: 'Light',
    progress3: 3,
    maxProgress3: 20,
  });
  assert.equal(flip.status, 'Stopping autoguider');
  assert.ok(!(flip.progress >= 0));
});

test('an image of a camera that tells nothing about itself is as in the list of the ninaAPI', () => {
  const known = { Filename: 'a.fits', ImageType: 'FLAT', Filter: 'r', HFR: 0 };
  const image = { number: 78, ...known };
  const unknown = {
    CameraName: '',
    TelescopeName: '',
    TargetName: '',
    ExposureTime: 'NaN',
    Temperature: 'NaN',
    Gain: -1,
    Offset: -1,
    Stars: -1,
    HFRStDev: 'NaN',
  };
  const expected = { ...image, ...unknown, Id: 's1-78', fromV3: true };
  assert.deepEqual(toHistoryEntry(image, NINA, 's1'), expected);
  assert.deepEqual(toHistoryEntry(image, PINS, 's1'), {
    ...expected,
    FocuserPosition: null,
    FocuserTemperature: null,
    IsDeleted: false,
  });
});

// --- The points of an autofocus ---------------------------------------------

/** What the app has written after each of these looks at a run, as pairs of the points and where the focuser stood. */
function follow(looks, startedAt = '2026-12-26T22:13:55Z') {
  return looks
    .reduce((before, [positions, focuser]) => {
      const points = positions
        .toSorted((a, b) => a - b)
        .map((position) => ({ position, value: position / 1000 }));
      return toAutofocusRun({ running: true, run: { startedAt, points } }, before, focuser);
    }, undefined)
    .points.map(({ Position }) => Position);
}

test('the newest point of an autofocus comes first, whichever end it was measured at', () => {
  // As NINA and PINS measured it: down first, then on above, as the focus lies there
  const down = [25003, 24994, 24985];
  const looks = down.map((_, i) => [down.slice(0, i + 1), down[i]]);
  assert.deepEqual(follow(looks), [24985, 24994, 25003]);
  looks.push([[...down, 25012], 25012], [[...down, 25012, 25021], 25021]);
  assert.deepEqual(follow(looks), [25021, 25012, 24985, 24994, 25003]);
  // The focuser has moved on or its position is not known
  assert.equal(follow([...looks, [[...down, 25012, 25021], 25030]])[0], 25021);
  assert.equal(follow(looks.map(([points]) => [points, undefined]))[0], 25021);
});

test('an app that is opened during an autofocus takes the end the focuser stands at', () => {
  assert.equal(follow([[[24985, 24994, 25003, 25012], 25012]])[0], 25012);
  assert.equal(follow([[[24985, 24994, 25003, 25012], 24985]])[0], 24985);
});

test('a second attempt and another run begin anew', () => {
  const first = [[25003, 24994], 24994];
  assert.deepEqual(follow([first, [[25003], 25003], [[25003, 25012], 25012]]), [25012, 25003]);
  const before = { lastStartTime: 'another', points: [{ Position: 25012, HFR: 2 }] };
  const points = [24994, 25012].map((position) => ({ position, value: 2 }));
  const { points: shown } = toAutofocusRun(
    { running: true, run: { startedAt: 'this', points } },
    before,
    24994
  );
  assert.equal(shown[0].Position, 24994);
});
