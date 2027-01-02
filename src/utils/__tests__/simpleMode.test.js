import test from 'node:test';
import assert from 'node:assert/strict';

const {
  SIMPLE_NAV_ITEMS,
  isHiddenInSimpleMode,
  simpleNavOrder,
  nightKey,
  isInNight,
  marksForNight,
  nightSteps,
  planPicturesTaken,
  SKIPPABLE_STEPS,
  currentStepId,
  leadStepId,
  endNightActions,
  isWarmingUp,
  simpleTargetSteps,
  targetsMissingSteps,
  refocusInterval,
  refocusState,
  calibrationRisk,
  addGuidingTime,
  guidingWasPoor,
} = await import('@/utils/simpleMode');
const {
  START_GUIDING_TYPE,
  CENTER_TYPE,
  CENTER_AND_ROTATE_TYPE,
  SLEW_TYPE,
  AF_AFTER_FILTER_CHANGE_TYPE,
  AF_AFTER_TIME_TYPE,
} = await import('@/utils/sequenceSimple');

function snapshot(overrides = {}) {
  return {
    hasEquipment: true,
    allConnected: true,
    camera: { connected: true, canCool: true, coolerOn: false, temperature: 20, targetTemp: -10 },
    mount: { connected: true, parked: false, tracking: true, slewing: false },
    focuser: { connected: true, afRunning: false, afDoneTonight: false },
    guider: { inProfile: true, state: 'Stopped' },
    sequence: { running: false, targets: 0, totalSeconds: 0, remainingSeconds: 0 },
    tppaRunning: false,
    marks: {},
    ...overrides,
  };
}

const statusOf = (steps, id) => steps.find((s) => s.id === id)?.status;

test('simple navigation keeps only its own entries, in its own order', () => {
  assert.equal(isHiddenInSimpleMode('home'), false);
  assert.equal(isHiddenInSimpleMode('settings'), false);
  assert.equal(isHiddenInSimpleMode('mount'), true);
  // The home page is the camera in the simple mode
  assert.equal(isHiddenInSimpleMode('camera'), true);
  assert.equal(isHiddenInSimpleMode('plugin-livestack'), false);
  assert.equal(isHiddenInSimpleMode('plugin-webcam'), true);
  assert.equal(isHiddenInSimpleMode('pins'), true);
  assert.equal(isHiddenInSimpleMode('monitoring'), true);
  assert.equal(isHiddenInSimpleMode('skyview'), false);
  assert.deepEqual(
    SIMPLE_NAV_ITEMS.map(simpleNavOrder),
    SIMPLE_NAV_ITEMS.map((_, i) => i)
  );
  assert.equal(simpleNavOrder('dome'), 99);
});

test('a night runs from noon to noon', () => {
  assert.equal(nightKey(new Date(2026, 10, 20, 21, 0)), '2026-11-20');
  assert.equal(nightKey(new Date(2026, 10, 21, 3, 30)), '2026-11-20');
  assert.equal(nightKey(new Date(2026, 10, 21, 11, 59)), '2026-11-20');
  assert.equal(nightKey(new Date(2026, 10, 21, 12, 0)), '2026-11-21');
  // Month and year boundaries
  assert.equal(nightKey(new Date(2027, 0, 1, 2, 0)), '2026-12-31');
});

test('isInNight accepts ms, ISO strings and dates and rejects garbage', () => {
  const key = '2026-11-20';
  assert.equal(isInNight(new Date(2026, 10, 21, 1, 0), key), true);
  assert.equal(isInNight(new Date(2026, 10, 21, 1, 0).getTime(), key), true);
  assert.equal(isInNight(new Date(2026, 10, 21, 1, 0).toISOString(), key), true);
  assert.equal(isInNight(new Date(2026, 10, 19, 23, 0), key), false);
  assert.equal(isInNight('', key), false);
  assert.equal(isInNight(null, key), false);
  assert.equal(isInNight('not a date', key), false);
});

test('marks of another night are dropped', () => {
  assert.deepEqual(marksForNight({ night: '2026-11-20', marks: { polar: 'done' } }, '2026-11-20'), {
    polar: 'done',
  });
  assert.deepEqual(
    marksForNight({ night: '2026-11-19', marks: { polar: 'done' } }, '2026-11-20'),
    {}
  );
  assert.deepEqual(marksForNight(undefined, '2026-11-20'), {});
});

test('steps come in the order of a night and optional ones only when they apply', () => {
  const ids = nightSteps(snapshot()).map((s) => s.id);
  // Focus before polar alignment and target: both plate-solve, which needs sharp stars.
  // Guiding is set up before the target: the plan slews there and starts guiding itself.
  assert.deepEqual(ids, [
    'connect',
    'cool',
    'mount',
    'focus',
    'polar',
    'guide',
    'target',
    'capture',
    'flats',
    'end',
  ]);

  const noCoolNoGuide = nightSteps(
    snapshot({
      camera: { connected: true, canCool: false },
      guider: { inProfile: false, state: '' },
    })
  ).map((s) => s.id);
  assert.equal(noCoolNoGuide.includes('cool'), false);
  assert.equal(noCoolNoGuide.includes('guide'), false);
});

test('connect is done only with equipment and everything connected', () => {
  assert.equal(statusOf(nightSteps(snapshot()), 'connect'), 'done');
  assert.equal(statusOf(nightSteps(snapshot({ allConnected: false })), 'connect'), 'open');
  assert.equal(statusOf(nightSteps(snapshot({ hasEquipment: false })), 'connect'), 'open');
});

test('cooling is read from the camera', () => {
  const cam = (c) => snapshot({ camera: { connected: true, canCool: true, ...c } });
  assert.equal(statusOf(nightSteps(cam({ coolerOn: false })), 'cool'), 'open');
  const cooling = { coolerOn: true, targetTemp: -10 };
  assert.equal(statusOf(nightSteps(cam({ ...cooling, temperature: 20 })), 'cool'), 'running');
  assert.equal(statusOf(nightSteps(cam({ ...cooling, temperature: -9.2 })), 'cool'), 'done');
  // Cooler reported on without a known target never counts as cooled
  assert.equal(
    statusOf(nightSteps(cam({ coolerOn: true, temperature: -10, targetTemp: undefined })), 'cool'),
    'running'
  );
  // A skip holds until the cooler is switched on anyway
  assert.equal(statusOf(nightSteps({ ...cam({}), marks: { cool: 'skipped' } }), 'cool'), 'skipped');
});

test('a cooler holding another temperature is no cooling in progress', () => {
  const cam = (c) => snapshot({ camera: { connected: true, canCool: true, ...c } });
  // Fresh profile with the simulator: holds -6 °C, target -10 °C, no ramp
  const holding = {
    coolerOn: true,
    ramping: false,
    setPoint: -6,
    temperature: -6,
    targetTemp: -10,
  };
  assert.equal(statusOf(nightSteps(cam(holding)), 'cool'), 'open');
  // A ramp towards the target runs
  assert.equal(
    statusOf(nightSteps(cam({ ...holding, ramping: true, setPoint: -8 })), 'cool'),
    'running'
  );
  // Ramp done, setpoint at the target, sensor still catching up
  assert.equal(
    statusOf(nightSteps(cam({ ...holding, setPoint: -10, temperature: -7 })), 'cool'),
    'running'
  );
  // A skip stays a skip
  assert.equal(
    statusOf(nightSteps({ ...cam(holding), marks: { cool: 'skipped' } }), 'cool'),
    'skipped'
  );
});

test('a warm-up is no cooling in progress', () => {
  const cam = (c) => snapshot({ camera: { connected: true, canCool: true, ...c } });
  const warming = { coolerOn: true, warming: true, targetTemp: -10, temperature: -7 };
  // Seen after "end the night": "Cool the camera - running -7 °C -> -10 °C" came first again
  assert.equal(statusOf(nightSteps({ ...cam(warming), marks: { end: 'done' } }), 'cool'), 'done');
  assert.equal(statusOf(nightSteps(cam(warming)), 'cool'), 'open');
  assert.equal(
    statusOf(nightSteps({ ...cam(warming), marks: { cool: 'skipped', end: 'done' } }), 'cool'),
    'skipped'
  );
});

test('a warm-up is recognised from the camera store or the setpoint', () => {
  const at = (setPoint, temperature, coolingState = 'holding') => ({
    coolingState,
    setPoint,
    temperature,
    targetTemp: -10,
  });
  assert.equal(isWarmingUp(at(-10, -10, 'warming')), true);
  // After a reload the store has no latch: the setpoint leads the sensor upwards
  assert.equal(isWarmingUp(at(-4, -7)), true);
  assert.equal(isWarmingUp(at(-6, -7, 'cooling')), true);
  // A cool-down ramp: setpoint above the target, but below the sensor
  assert.equal(isWarmingUp(at(15, 18, 'cooling')), false);
  assert.equal(isWarmingUp(at(-10, -10)), false);
  assert.equal(isWarmingUp(at('NaN', -7)), false);
});

test('mount is ready when unparked and tracking', () => {
  const m = (mount) => statusOf(nightSteps(snapshot({ mount })), 'mount');
  assert.equal(m({ connected: true, parked: false, tracking: true }), 'done');
  assert.equal(m({ connected: true, parked: true, tracking: false }), 'open');
  assert.equal(m({ connected: true, parked: false, tracking: false }), 'open');
  assert.equal(m({ connected: true, parked: false, tracking: false, slewing: true }), 'running');
  assert.equal(m({ connected: false }), 'open');
});

test('manual steps follow their marks, live activity shows as running', () => {
  const steps = nightSteps(snapshot({ marks: { polar: 'done', focus: 'skipped' } }));
  assert.equal(statusOf(steps, 'polar'), 'done');
  assert.equal(statusOf(steps, 'focus'), 'skipped');
  assert.equal(statusOf(nightSteps(snapshot({ tppaRunning: true })), 'polar'), 'running');
  assert.equal(
    statusOf(nightSteps(snapshot({ tppaRunning: true, marks: { polar: 'done' } })), 'polar'),
    'done'
  );
});

test('focus is done after an autofocus tonight or a manual mark', () => {
  const f = (focuser, marks = {}) => statusOf(nightSteps(snapshot({ focuser, marks })), 'focus');
  assert.equal(f({ afRunning: true }), 'running');
  assert.equal(f({ afDoneTonight: true }), 'done');
  assert.equal(f({}, { focus: 'done' }), 'done');
  assert.equal(f({}), 'open');
  // A running autofocus beats an earlier skip
  assert.equal(f({ afRunning: true }, { focus: 'skipped' }), 'running');
});

test('guiding is set up once the guider is chosen and calibrated', () => {
  const g = (guider, marks = {}) =>
    statusOf(
      nightSteps(snapshot({ guider: { inProfile: true, state: 'Stopped', ...guider }, marks })),
      'guide'
    );
  assert.equal(g({ ready: true, calibrated: true }), 'done');
  // Guiding itself is the plan's job: a stopped guider with a calibration is still set up
  assert.equal(g({ ready: true, calibrated: true, state: 'Stopped' }), 'done');
  assert.equal(g({ ready: true, calibrated: false }), 'open');
  assert.equal(g({ ready: false, calibrated: true }), 'open');
  assert.equal(g({ ready: true, calibrated: false, state: 'Calibrating' }), 'running');
  assert.equal(g({ ready: true, calibrated: false }, { guide: 'skipped' }), 'skipped');
  // Only the guider can say it is calibrated
  assert.equal(g({ ready: true, calibrated: false }, { guide: 'done' }), 'open');
});

test('the target step is done once the plan has a target', () => {
  const t = (sequence) =>
    statusOf(nightSteps(snapshot({ sequence: { ...snapshot().sequence, ...sequence } })), 'target');
  assert.equal(t({ targets: 1, targetSet: true }), 'done');
  assert.equal(t({ targets: 1, targetSet: false }), 'open');
  assert.equal(t({ targets: 0 }), 'open');
});

test('capture runs with the sequence and is done once the plan is through', () => {
  const c = (sequence) => statusOf(nightSteps(snapshot({ sequence })), 'capture');
  assert.equal(
    c({ running: true, targets: 1, totalSeconds: 100, remainingSeconds: 100 }),
    'running'
  );
  assert.equal(c({ running: false, targets: 1, totalSeconds: 100, remainingSeconds: 0 }), 'done');
  assert.equal(c({ running: false, targets: 0, totalSeconds: 0, remainingSeconds: 0 }), 'open');
  assert.equal(c({ running: false, targets: 2, totalSeconds: 100, remainingSeconds: 50 }), 'open');
  // A target without any exposure is not "all pictures taken"
  assert.equal(c({ running: false, targets: 1, totalSeconds: 0, remainingSeconds: 0 }), 'open');
});

test("an earlier night's finished plan is not tonight's target or pictures", () => {
  const base = { running: false, targets: 1, targetSet: true, totalSeconds: 100 };
  const at = (sequence) => {
    const steps = nightSteps(snapshot({ sequence: { ...base, ...sequence } }));
    return [statusOf(steps, 'target'), statusOf(steps, 'capture'), nightPhase(steps)];
  };
  assert.deepEqual(at({ remainingSeconds: 0, takenTonight: true }), ['done', 'done', 'finished']);
  assert.deepEqual(at({ remainingSeconds: 0, takenTonight: false }), ['open', 'open', 'prepare']);
  // Unknown history: nothing is claimed about the night
  assert.deepEqual(at({ remainingSeconds: 0 }), ['done', 'done', 'finished']);
  // A new target was added to the old plan
  assert.deepEqual(at({ remainingSeconds: 50, takenTonight: false }), ['done', 'open', 'prepare']);
  assert.equal(at({ remainingSeconds: 0, takenTonight: false, running: true })[1], 'running');
  // Dawn ended the plan; before the night's first picture it is only not dark yet
  assert.deepEqual(at({ remainingSeconds: 50, takenTonight: true, cutOff: true }), [
    'done',
    'done',
    'finished',
  ]);
  assert.deepEqual(at({ remainingSeconds: 50, takenTonight: false, cutOff: true }), [
    'done',
    'open',
    'prepare',
  ]);
});

test('planPicturesTaken looks at what a plan takes, in the given night', () => {
  const taken = (ImageType, Date) => planPicturesTaken([{ ImageType, Date }], '2026-11-20');
  assert.equal(taken('LIGHT', '2026-11-21T02:00:00'), true);
  assert.equal(taken('DARK', '2026-11-20T23:00:00'), true);
  assert.equal(taken('LIGHT', '2026-11-20T02:00:00'), false);
  assert.equal(taken('SNAPSHOT', '2026-11-20T23:00:00'), false);
  assert.equal(taken('FLAT', '2026-11-20T18:00:00'), false);
  assert.equal(planPicturesTaken([], '2026-11-20'), false);
  assert.equal(planPicturesTaken(null, '2026-11-20'), undefined);
});

test('the current step is the first that is neither done nor skipped', () => {
  const steps = nightSteps(
    snapshot({
      camera: { connected: true, canCool: true, coolerOn: true, temperature: -10, targetTemp: -10 },
      marks: { polar: 'skipped' },
    })
  );
  // Focus is open and comes before polar alignment
  assert.equal(currentStepId(steps), 'focus');
  const focused = nightSteps(
    snapshot({
      camera: { connected: true, canCool: true, coolerOn: true, temperature: -10, targetTemp: -10 },
      marks: { focus: 'done', polar: 'skipped' },
    })
  );
  assert.equal(currentStepId(focused), 'guide');
  assert.equal(currentStepId([{ id: 'a', status: 'done' }]), null);
  // Cooling runs by itself: the next open step is the one to work on
  const cooling = nightSteps(
    snapshot({
      camera: { connected: true, canCool: true, coolerOn: true, temperature: 15, targetTemp: -10 },
    })
  );
  assert.equal(statusOf(cooling, 'cool'), 'running');
  assert.equal(currentStepId(cooling), 'focus');
  // After the night was ended nothing asks for attention, not even the parked mount
  const ended = nightSteps(
    snapshot({
      mount: { connected: true, parked: true, tracking: false, slewing: false },
      marks: { end: 'done' },
    })
  );
  assert.equal(statusOf(ended, 'mount'), 'open');
  assert.equal(currentStepId(ended), null);
  // Nothing open: the running step is the one to watch
  assert.equal(
    currentStepId([
      { id: 'a', status: 'done' },
      { id: 'b', status: 'running' },
    ]),
    'b'
  );
});

test('the start page leads with a run that keeps camera or mount busy', () => {
  const step = (id, status) => ({ id, status });
  // The current step is the next open one; its button could not work during the run
  const whileRunning = (id) => [
    step('connect', 'done'),
    step(id, 'running'),
    step('target', 'open'),
    step('end', 'open'),
  ];
  for (const id of ['focus', 'polar', 'guide']) {
    assert.equal(currentStepId(whileRunning(id)), 'target');
    assert.equal(leadStepId(whileRunning(id)), id);
  }
  // Cooling runs on its own, the next step can be worked on meanwhile
  assert.equal(leadStepId(whileRunning('cool')), 'target');
  assert.equal(leadStepId([step('connect', 'done'), step('focus', 'open')]), 'focus');
  // The night was ended: nothing leads, whatever still runs
  assert.equal(currentStepId([step('focus', 'running'), step('end', 'done')]), null);
  assert.equal(leadStepId([step('focus', 'running'), step('end', 'done')]), null);
});

test('end of night runs only what applies, sequence first and camera last', () => {
  assert.deepEqual(
    endNightActions({ sequenceRunning: true, guiding: true, mountUnparked: true, coolerOn: true }),
    ['stopSequence', 'stopGuiding', 'parkMount', 'warmCamera']
  );
  assert.deepEqual(
    endNightActions({
      sequenceRunning: false,
      guiding: false,
      mountUnparked: true,
      coolerOn: false,
    }),
    ['parkMount']
  );
  assert.deepEqual(endNightActions({}), []);
});

const { latestPicture, hfrSeries } = await import('@/utils/simpleMode');

const shot = (date, extra = {}) => ({ Date: date, HFR: 2.5, Stars: 120, ...extra });

test('the newest picture wins, preview or saved', () => {
  const history = [shot('2026-11-20T21:00:00Z'), shot('2026-11-20T21:05:00Z')];
  const t0505 = Date.parse('2026-11-20T21:05:00Z');

  assert.equal(latestPicture({ preview: null, history }).index, 1);
  assert.equal(
    latestPicture({ preview: { url: 'blob:x', atMs: t0505 + 60000 }, history }).source,
    'preview'
  );
  assert.equal(
    latestPicture({ preview: { url: 'blob:x', atMs: t0505 - 60000 }, history }).source,
    'history'
  );
  assert.equal(
    latestPicture({ preview: { url: 'blob:x', atMs: 1 }, history: null }).source,
    'preview'
  );
  assert.equal(latestPicture({ preview: null, history: [] }), null);
  // A deleted newest picture falls back to the one before
  assert.equal(latestPicture({ preview: null, history, isDeleted: (_, i) => i === 1 }).index, 0);
});

test('a preview and a saved picture of the same frame show the saved one', () => {
  const history = [shot('2026-11-20T21:05:00Z', { TargetName: 'M 31', ExposureTime: 10 })];
  const t0505 = Date.parse('2026-11-20T21:05:00Z');
  // A plan frame arrives as preview a few seconds after it was saved
  const same = latestPicture({ preview: { url: 'blob:x', atMs: t0505 + 3000 }, history });
  assert.equal(same.source, 'history');
  assert.equal(same.entry.TargetName, 'M 31');
  // The rig's clock is off by an hour; the arrival time on this device decides
  const arrived = Date.now();
  assert.equal(
    latestPicture({
      preview: { url: 'blob:x', atMs: arrived + 2000 },
      history,
      historyArrivedAtMs: arrived,
    }).source,
    'history'
  );
  assert.equal(
    latestPicture({
      preview: { url: 'blob:x', atMs: arrived + 120000 },
      history,
      historyArrivedAtMs: arrived,
    }).source,
    'preview'
  );
  // A test picture right after the last plan frame is still the test picture
  assert.equal(
    latestPicture({
      preview: { url: 'blob:x', atMs: arrived + 8000, own: true },
      history,
      historyArrivedAtMs: arrived,
    }).source,
    'preview'
  );
});

test('the HFR trend keeps the last pictures with a usable HFR, oldest first', () => {
  const history = [
    shot('a', { HFR: 3 }),
    shot('b', { HFR: 'NaN' }),
    shot('c', { HFR: 0 }),
    shot('d', { HFR: 2.4, Stars: 'NaN' }),
    shot('e', { HFR: 2.2 }),
  ];
  assert.deepEqual(
    hfrSeries(history).map((p) => p.hfr),
    [3, 2.4, 2.2]
  );
  assert.equal(hfrSeries(history)[1].stars, null);
  assert.deepEqual(
    hfrSeries(history, 2).map((p) => p.hfr),
    [2.4, 2.2]
  );
  assert.deepEqual(hfrSeries(null), []);
});

const {
  nightPhase,
  targetStepActivity,
  guidingExpected,
  planStartSteps,
  imagingActivity,
  imagingVerdict,
  QUALITY_SCALES,
  rateCooling,
  scalePercent,
  rateGuiding,
  hfrHealth,
  histogramSummary,
  nightFrames,
  runningPlanPosition,
} = await import('@/utils/simpleMode');

test('nightPhase follows the capture and end steps', () => {
  const steps = (capture, end = 'open') => [
    { id: 'connect', status: 'done' },
    { id: 'capture', status: capture },
    { id: 'end', status: end },
  ];
  assert.equal(nightPhase(steps('open')), 'prepare');
  assert.equal(nightPhase(steps('running')), 'imaging');
  assert.equal(nightPhase(steps('done')), 'finished');
  // An ended night stays ended even if a plan is started again by mistake elsewhere
  assert.equal(nightPhase(steps('running', 'done')), 'ended');
});

test('targetStepActivity and guidingExpected follow the steps of the running target', () => {
  const step = (FullTypeName, Status) => ({ FullTypeName, Status });
  const target = (center, guide, Status = 'RUNNING') => ({
    Status,
    Items: [step(CENTER_TYPE, center), step(START_GUIDING_TYPE, guide)],
  });
  const centering = target('RUNNING', 'CREATED');
  assert.equal(targetStepActivity(centering), 'centering');
  assert.equal(guidingExpected(centering), false);
  const starting = target('FINISHED', 'RUNNING');
  assert.equal(targetStepActivity(starting), 'startingGuiding');
  assert.equal(guidingExpected(starting), false);
  // Between two steps "start guiding" is still to come
  assert.equal(guidingExpected(target('FINISHED', 'CREATED')), false);
  assert.equal(targetStepActivity(target('FINISHED', 'FINISHED')), null);
  for (const guide of ['FINISHED', 'FAILED', 'DISABLED']) {
    assert.equal(guidingExpected(target('FINISHED', guide)), true);
  }
  assert.equal(guidingExpected({ Status: 'RUNNING', Items: [] }), true);
  // Before the first target (cooling) and after the last one (parking)
  assert.equal(guidingExpected(target('FINISHED', 'FINISHED', 'FINISHED')), false);
  assert.equal(guidingExpected(null), false);
  assert.equal(targetStepActivity(null), null);
});

test('imagingActivity puts what pauses the pictures first', () => {
  const base = { afRunning: false, slewing: false, guiderState: 'Guiding', exposing: true };
  assert.equal(imagingActivity(base), 'exposing');
  assert.equal(imagingActivity({ ...base, afRunning: true, slewing: true }), 'autofocus');
  assert.equal(imagingActivity({ ...base, slewing: true }), 'slewing');
  assert.equal(imagingActivity({ ...base, guiderState: 'Calibrating' }), 'calibrating');
  assert.equal(imagingActivity({ ...base, settling: true }), 'settling');
  assert.equal(imagingActivity({ ...base, exposing: false }), 'busy');
});

test('imagingVerdict lets a listed problem win over the ratings', () => {
  assert.equal(imagingVerdict({}), 'waiting');
  assert.equal(imagingVerdict({ levels: [null, null] }), 'waiting');
  assert.equal(imagingVerdict({ levels: ['good', null] }), 'good');
  // "ok" guiding is still fine; only "poor" asks for a look
  assert.equal(imagingVerdict({ levels: ['ok', 'good'] }), 'good');
  assert.equal(imagingVerdict({ levels: ['good', 'poor'] }), 'warn');
  assert.equal(imagingVerdict({ alerts: [{ level: 'warn' }], levels: ['good'] }), 'warn');
  assert.equal(
    imagingVerdict({ alerts: [{ level: 'warn' }, { level: 'danger' }], levels: ['good'] }),
    'danger'
  );
});

test('rateCooling allows a few degrees around the target', () => {
  assert.deepEqual(rateCooling(-9, -10), { level: 'good', offset: 1 });
  assert.equal(rateCooling(-12, -10).level, 'good');
  assert.equal(rateCooling(-7.5, -10).level, 'poor');
  assert.equal(rateCooling(-7.5, null).level, null);
  assert.equal(rateCooling(null, -10).level, null);
});

test('scalePercent places a value on its quality scale', () => {
  const scale = QUALITY_SCALES.sharpness;
  // The scale's zones match the rating thresholds of hfrHealth
  assert.ok(scale.good < scale.ok && scale.ok < scale.max);
  assert.equal(scalePercent(0, scale), 0);
  assert.equal(scalePercent(scale.max / 2, scale), 50);
  // Smaller stars than before and values beyond the scale stay on it
  assert.equal(scalePercent(-0.2, scale), 0);
  assert.equal(scalePercent(5, scale), 100);
  assert.equal(scalePercent(null, scale), null);
});

test('rateGuiding compares the RMS with the image scale', () => {
  assert.equal(rateGuiding(0.6, 1.5).level, 'good');
  assert.equal(rateGuiding(1.2, 1.5).level, 'ok');
  assert.equal(rateGuiding(2, 1.5).level, 'poor');
  assert.equal(rateGuiding(null, 1.5).level, null);
  assert.equal(rateGuiding(0.8, null).level, null);
});

test('hfrHealth compares the newest HFR with earlier frames of the same filter', () => {
  const frames = (filter, values) => values.map((HFR) => ({ HFR, Filter: filter, Stars: 100 }));
  const history = [
    ...frames('L', [2, 2, 2.1, 1.9]),
    ...frames('Ha', [3, 3]),
    ...frames('L', [2.6]),
  ];
  const health = hfrHealth(history);
  assert.equal(health.filter, 'L');
  assert.equal(health.baseline, 2);
  assert.ok(Math.abs(health.change - 0.3) < 1e-9);
  assert.equal(health.level, 'poor');

  // Too few earlier frames of that filter: value only, no verdict
  const fresh = hfrHealth([...frames('L', [2, 2, 2]), ...frames('Ha', [3])]);
  assert.equal(fresh.hfr, 3);
  assert.equal(fresh.level, null);

  assert.equal(hfrHealth([]), null);
  // Deleted frames do not count
  assert.equal(hfrHealth(frames('L', [2, 2, 2, 2.05]), (_, i) => i === 3).hfr, 2);
});

test('nightFrames counts the light frames of the night only', () => {
  const history = [
    { ImageType: 'LIGHT', Date: '2026-11-20T23:00:00', ExposureTime: 300, HFR: 2 },
    { ImageType: 'LIGHT', Date: '2026-11-21T02:00:00', ExposureTime: 300, HFR: 3 },
    { ImageType: 'SNAPSHOT', Date: '2026-11-21T02:10:00', ExposureTime: 5, HFR: 2 },
    { ImageType: 'LIGHT', Date: '2026-11-19T23:00:00', ExposureTime: 300, HFR: 2 },
  ];
  assert.deepEqual(nightFrames(history, '2026-11-20'), {
    frames: 2,
    seconds: 600,
    medianHfr: 2.5,
  });
});

test('runningPlanPosition prefers the running target and row', () => {
  const row = (status, remainingSeconds) => ({ status, enabled: true, remainingSeconds });
  const done = {
    container: { Status: 'FINISHED' },
    rows: [row('FINISHED', 0)],
    remainingSeconds: 0,
  };
  const running = {
    container: { Status: 'RUNNING', Name: 'M 31' },
    rows: [row('FINISHED', 0), row('RUNNING', 600), row('CREATED', 600)],
    remainingSeconds: 1200,
    endMs: 5,
  };
  const position = runningPlanPosition({ targets: [done, running] });
  assert.equal(position.container.Name, 'M 31');
  assert.equal(position.row, running.rows[1]);

  // Between items: the first row with frames left
  const between = {
    ...running,
    container: { Status: 'CREATED', Name: 'M 33' },
    rows: [row('FINISHED', 0), row('CREATED', 600)],
  };
  assert.equal(runningPlanPosition({ targets: [done, between] }).row, between.rows[1]);
  assert.equal(runningPlanPosition({ targets: [done] }), null);
});

test('histogramSummary counts the pixels at the extremes and zooms to the data', () => {
  const histogram = new Uint32Array(65536);
  histogram[100] = 3; // minimum
  for (let v = 180; v < 260; v++) histogram[v] = 1000; // sky background
  histogram[65535] = 42; // saturated stars
  const raw = {
    meta: { bitDepth: 16, stats: [{ min: 100, max: 65535, median: 220, mad: 20 }] },
    histograms: [histogram],
  };
  const summary = histogramSummary(raw, 40);
  assert.equal(summary.min, 100);
  assert.equal(summary.minCount, 3);
  assert.equal(summary.max, 65535);
  assert.equal(summary.maxCount, 42);
  assert.equal(summary.saturated, true);
  assert.equal(summary.bins.length, 40);
  // The view starts at the darkest data, not at 0, so the background is not one spike
  assert.ok(summary.lo >= 100 && summary.lo < 180);
  // ... and ends near the background, not at the saturated stars
  assert.ok(summary.hi < 1000);
  assert.ok(summary.bins.filter((b) => b > 0).length > 5);

  // 14-bit data below its own limit is not saturated
  const unsaturated = histogramSummary({
    meta: { bitDepth: 14, stats: [{ min: 100, max: 9000, median: 220, mad: 20 }] },
    histograms: [histogram],
  });
  assert.equal(unsaturated.saturated, false);

  assert.equal(histogramSummary({ meta: { stats: [] }, histograms: [] }), null);
});

test('simple targets are centered, turned with a rotator and guided unless guiding is skipped', () => {
  assert.deepEqual(simpleTargetSteps(), {
    slewMode: 'center',
    startGuiding: true,
    afOnFilterChange: false,
  });
  assert.deepEqual(
    simpleTargetSteps({ rotator: true, guiding: false, focusOnFilterChange: true }),
    {
      slewMode: 'centerAndRotate',
      startGuiding: false,
      afOnFilterChange: true,
    }
  );
});

test('planStartSteps names what the plan does at the targets with pictures left', () => {
  const step = (FullTypeName, Status = 'CREATED') => ({ FullTypeName, Status });
  const target = (items, { remaining = 100, triggers = [] } = {}) => ({
    container: { Items: items, Triggers: triggers },
    remainingSeconds: remaining,
  });
  const full = target([step(CENTER_TYPE), step(START_GUIDING_TYPE)], {
    triggers: [step(AF_AFTER_FILTER_CHANGE_TYPE)],
  });
  const rotated = target([step(CENTER_AND_ROTATE_TYPE), step(START_GUIDING_TYPE)]);
  const bare = target([step(SLEW_TYPE), step(START_GUIDING_TYPE, 'DISABLED')]);
  const done = target([], { remaining: 0 });

  const all = { targets: 1, approach: 'center', guiding: 'all', focus: true };
  assert.deepEqual(planStartSteps({ targets: [full, done] }), all);
  assert.deepEqual(planStartSteps({ targets: [full, rotated] }), {
    ...all,
    targets: 2,
    focus: false,
  });
  const none = { targets: 1, approach: 'slew', guiding: 'none', focus: false };
  assert.deepEqual(planStartSteps({ targets: [bare] }), none);
  assert.deepEqual(planStartSteps({ targets: [full, bare] }), {
    targets: 2,
    approach: 'mixed',
    guiding: 'mixed',
    focus: false,
  });
  assert.equal(
    planStartSteps({ targets: [target([step(CENTER_TYPE, 'DISABLED')])] }).approach,
    'off'
  );
  assert.deepEqual(planStartSteps(null), { ...none, targets: 0, approach: 'off' });
});

test('targetsMissingSteps lists targets with pictures left that are not slewed to or guided', () => {
  const target = (items, extra = {}) => ({
    container: { Id: extra.id ?? 'x', Status: extra.status ?? 'CREATED', Items: items },
    remainingSeconds: extra.remaining ?? 100,
  });
  const center = { FullTypeName: CENTER_TYPE, Status: 'CREATED' };
  const guide = { FullTypeName: START_GUIDING_TYPE, Status: 'CREATED' };
  const complete = target([center, guide], { id: 'ok' });
  const noGuide = target([center], { id: 'noGuide' });
  const noSlew = target([guide], { id: 'noSlew' });
  const guideOff = target([{ FullTypeName: SLEW_TYPE }, { ...guide, Status: 'DISABLED' }], {
    id: 'guideOff',
  });
  const finished = target([], { id: 'finished', remaining: 0 });
  const running = target([], { id: 'running', status: 'RUNNING' });
  const summary = { targets: [complete, noGuide, noSlew, guideOff, finished, running] };

  assert.deepEqual(
    targetsMissingSteps(summary).map((c) => c.Id),
    ['noGuide', 'noSlew', 'guideOff']
  );
  // Without guiding only the approach counts
  assert.deepEqual(
    targetsMissingSteps(summary, { guiding: false }).map((c) => c.Id),
    ['noSlew']
  );
  assert.deepEqual(targetsMissingSteps(null), []);
});

test('targetsMissingSteps lists targets that do not refocus after a filter change', () => {
  const steps = [
    { FullTypeName: CENTER_TYPE, Status: 'CREATED' },
    { FullTypeName: START_GUIDING_TYPE, Status: 'CREATED' },
  ];
  const target = (id, triggers) => ({
    container: { Id: id, Status: 'CREATED', Items: steps, Triggers: triggers },
    remainingSeconds: 100,
  });
  const afc = { FullTypeName: AF_AFTER_FILTER_CHANGE_TYPE, Status: 'CREATED' };
  const summary = {
    targets: [
      target('ok', [afc]),
      target('none', []),
      target('off', [{ ...afc, Status: 'DISABLED' }]),
    ],
  };

  assert.deepEqual(
    targetsMissingSteps(summary, { afOnFilterChange: true }).map((c) => c.Id),
    ['none', 'off']
  );
  // Without a filter wheel the trigger is not asked for
  assert.deepEqual(targetsMissingSteps(summary), []);
});

test('calibrationRisk flags targets near the pole or low in the sky', () => {
  assert.equal(calibrationRisk({ decDeg: 41, altitudeDeg: 60 }), null);
  assert.equal(calibrationRisk({ decDeg: 69, altitudeDeg: 60 }), 'nearPole');
  assert.equal(calibrationRisk({ decDeg: -75, altitudeDeg: 60 }), 'nearPole');
  assert.equal(calibrationRisk({ decDeg: 10, altitudeDeg: 20 }), 'low');
  // Unknown values are no risk
  assert.equal(calibrationRisk({ decDeg: null, altitudeDeg: undefined }), null);
});

test('the guiding tally counts rated time per night and ignores gaps', () => {
  let tally = null;
  tally = addGuidingTime(tally, { night: 'n1', level: 'good', elapsedMs: 2000 });
  tally = addGuidingTime(tally, { night: 'n1', level: 'poor', elapsedMs: 3000 });
  assert.deepEqual(tally, { night: 'n1', guidedMs: 5000, poorMs: 3000 });
  // A gap (app in the background) and an unknown rating add nothing
  assert.deepEqual(addGuidingTime(tally, { night: 'n1', level: 'poor', elapsedMs: 600000 }), tally);
  assert.deepEqual(addGuidingTime(tally, { night: 'n1', level: null, elapsedMs: 2000 }), tally);
  // A new night starts over
  assert.deepEqual(addGuidingTime(tally, { night: 'n2', level: 'ok', elapsedMs: 2000 }), {
    night: 'n2',
    guidedMs: 2000,
    poorMs: 0,
  });
});

test('the coach is recommended after a long, mostly poor guided night', () => {
  const min = 60 * 1000;
  assert.equal(guidingWasPoor({ guidedMs: 60 * min, poorMs: 30 * min }), true);
  assert.equal(guidingWasPoor({ guidedMs: 60 * min, poorMs: 10 * min }), false);
  // Too short to judge
  assert.equal(guidingWasPoor({ guidedMs: 10 * min, poorMs: 10 * min }), false);
  assert.equal(guidingWasPoor(null), false);
});

test('the flats step follows the flat run and the marks of the night', () => {
  const flats = (overrides) => statusOf(nightSteps(snapshot(overrides)), 'flats');
  assert.equal(flats({}), 'open');
  assert.equal(flats({ flats: { running: true, succeededTonight: false } }), 'running');
  assert.equal(flats({ flats: { running: false, succeededTonight: true } }), 'done');
  assert.equal(flats({ marks: { flats: 'skipped' } }), 'skipped');
  // A run that starts after skipping shows as running.
  assert.equal(
    flats({ marks: { flats: 'skipped' }, flats: { running: true, succeededTonight: false } }),
    'running'
  );
});

test('flats can be skipped for the night', () => {
  assert.equal(SKIPPABLE_STEPS.includes('flats'), true);
});

test('regular refocusing is read from the global trigger', () => {
  const trigger = { FullTypeName: AF_AFTER_TIME_TYPE, Status: 'CREATED', Amount: 90 };
  assert.deepEqual(refocusState([trigger]), {
    active: true,
    minutes: 90,
    running: false,
    chosen: true,
  });
  assert.deepEqual(refocusState([], [{ Triggers: [] }]), {
    active: false,
    minutes: null,
    running: false,
    chosen: false,
  });
  // Switched off, or a target's own trigger: a new target must not switch it on
  const off = refocusState([{ ...trigger, Status: 'DISABLED' }]);
  assert.equal(off.active, false);
  assert.equal(off.chosen, true);
  assert.equal(refocusState([], [{ Triggers: [trigger] }]).chosen, true);
});

test('the refocus interval names full hours as hours', () => {
  assert.deepEqual(refocusInterval(30), { unit: 'minutes', count: 30 });
  assert.deepEqual(refocusInterval(60), { unit: 'hours', count: 1 });
  assert.deepEqual(refocusInterval(90), { unit: 'minutes', count: 90 });
  assert.deepEqual(refocusInterval(120), { unit: 'hours', count: 2 });
});

const { hfrAxis, hfrOfNight } = await import('@/utils/simpleMode');

test('the HFR of the night takes only measured light frames of that night', () => {
  const at = (hour, extra) => ({
    Date: new Date(2026, 10, 20, hour).toISOString(),
    ImageType: 'LIGHT',
    Filter: 'L',
    HFR: 2.5,
    ...extra,
  });
  const history = [
    at(3), // the night before
    at(21),
    at(22, { HFR: 0 }),
    at(22, { HFR: 'NaN' }),
    at(22, { ImageType: 'FLAT' }),
    at(23, { HFR: 3, Filter: 'R' }),
    at(23, { HFR: 4 }),
  ];
  const night = nightKey(new Date(2026, 10, 20, 23));
  assert.deepEqual(
    hfrOfNight(history, night, (_, index) => index === 6).map(({ hfr, filter }) => [hfr, filter]),
    [
      [2.5, 'L'],
      [3, 'R'],
    ]
  );
  assert.deepEqual(hfrOfNight(null, night), []);
});

test('the HFR axis holds all values, stays calm on a steady night and has few ticks', () => {
  assert.deepEqual(hfrAxis([2.1, 2.1]).ticks, [2, 2.2]);
  for (const values of [[2.1], [0.1, 0.12], [1.8, 2.4], [2, 9], [3, 60]]) {
    const { min, max, ticks } = hfrAxis(values);
    assert.ok(min >= 0 && min <= Math.min(...values) && max >= Math.max(...values), `${values}`);
    assert.ok(max - min >= 0.5 - 1e-9);
    assert.ok(ticks.length >= 1 && ticks.length <= 4, `${values}: ${ticks}`);
    assert.ok(ticks.every((tick) => tick >= min - 1e-9 && tick <= max + 1e-9));
  }
});

const { starlessFrames } = await import('@/utils/simpleMode');

test('starlessFrames counts the newest light frames without stars in a row', () => {
  const light = (HFR, Date = '2026-12-10T23:00:00', ImageType = 'LIGHT') => ({
    HFR,
    Date,
    ImageType,
  });
  const night = nightKey(new Date('2026-12-10T23:00:00'));
  const count = (...list) => starlessFrames(list, night);

  assert.equal(starlessFrames(null, night), 0);
  assert.equal(count(light(0), light(2.1)), 0, 'the newest one has stars');
  assert.equal(count(light(2.1), light(0), light('NaN'), light(null)), 3);
  assert.equal(count(light(0), light(2.1), light(0)), 1, 'only since the last stars');
  assert.equal(count(light(0), light(0, undefined, 'FLAT')), 1, 'flats have no stars anyway');
  assert.equal(count(light(0, '2026-12-09T23:00:00'), light(0)), 1, 'not the night before');
  assert.equal(
    starlessFrames([light(2.1), light(0)], night, (_, index) => index === 1),
    0,
    'deleted ones do not count'
  );
});
