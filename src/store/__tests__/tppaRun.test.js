import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { useTppaStore } = await import('@/store/tppaStore');
const { default: apiService } = await import('@/services/apiService');

const status = (Status, Progress = -1) => ({ Response: { Status, Progress } });
const errors = (AzimuthError, AltitudeError, TotalError) => ({
  Response: { AzimuthError, AltitudeError, TotalError },
});

function setup(t) {
  freshPinia();
  const { createSetting, getTppaInfo } = apiService;
  const saved = [];
  apiService.createSetting = async (setting) => {
    saved.push(setting);
    return { StatusCode: 200 };
  };
  const store = useTppaStore();
  t.after(() => {
    store.clearRun();
    Object.assign(apiService, { createSetting, getTppaInfo });
  });
  return { store, saved };
}

test('a run from the start to the result', (t) => {
  const { store, saved } = setup(t);
  assert.equal(store.phase, 'idle');
  store.beginRun();
  store.handleMessage(status('Capturing new image to solve...'));
  store.handleMessage(status('Moving to next point', 0.1));
  // The answer to the start may come late
  store.handleMessage({ Response: 'started procedure' });
  assert.equal(store.phase, 'measuring');
  assert.equal(store.run.point, 2);

  store.handleMessage(errors(0.3, 0.2, 0.36));
  store.handleMessage(errors(0.01, 0.005, 0.011));
  assert.equal(store.phase, 'adjusting');
  assert.equal(store.trail.length, 2);

  store.endRun();
  assert.equal(store.phase, 'result');
  assert.equal(store.stoppedAfterRun, true);
  assert.equal(store.result.startDeg, 0.36);
  assert.equal(store.result.totalDeg, 0.011);
  assert.deepEqual(
    saved.map(({ Key }) => Key),
    ['tppa_last_result']
  );
});

test('what TPPA still sends after the stop does not start it again', (t) => {
  const { store, saved } = setup(t);
  store.beginRun();
  store.handleMessage({ Response: 'stopped procedure' });
  store.handleMessage(status('Move mount along RA axis! 0°/10°'));
  assert.equal(store.isRunning, false);
  assert.equal(store.phase, 'idle');
  assert.equal(saved.length, 0, 'without a measurement there is no result');
});

test('a run of another client shows up, without a number for the point', (t) => {
  const { store } = setup(t);
  store.endRun();
  store.clearRun();
  // Longer ago than the aftermath of a stop
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 10000 });
  store.handleMessage(status('Solving image...'));
  assert.equal(store.phase, 'measuring');
  assert.equal(store.run.point, null);
});

test('paused stays paused while the last picture is still worked on', (t) => {
  const { store } = setup(t);
  store.beginRun();
  store.handleMessage({ Response: 'paused procedure' });
  store.handleMessage(status('Solving image...'));
  assert.equal(store.isPause, true);
  store.handleMessage({ Response: 'resumed procedure' });
  assert.equal(store.isPause, false);
});

test('the backend tells when an alignment ended by itself', async (t) => {
  const { store } = setup(t);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  apiService.getTppaInfo = async () => ({ Success: true, IsRunning: false });
  store.beginRun();
  store.handleMessage(errors(0.01, 0, 0.01));
  await store.fetchInfo();
  assert.equal(store.isRunning, true, 'it may not have begun yet');
  t.mock.timers.tick(6000);
  await store.fetchInfo();
  assert.equal(store.phase, 'result');
});

test('an alignment that ended by itself below the tolerance says so', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const { store } = setup(t);
  let IsRunning = true;
  apiService.getTppaInfo = async () => ({ Success: true, IsRunning });
  store.beginRun(1);
  t.mock.timers.tick(6000);
  store.handleMessage(errors(0.3, 0.2, 0.36));
  t.mock.timers.tick(2000);
  assert.equal(store.phase, 'adjusting');

  IsRunning = false;
  store.handleMessage(errors(0.01, 0.005, 0.011));
  t.mock.timers.tick(1500);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.phase, 'result');
  assert.equal(store.result.finishedBelow, 1);
});

test('stopped by hand below the tolerance is not called finished by itself', (t) => {
  const { store } = setup(t);
  store.beginRun(1);
  store.handleMessage(errors(0.01, 0.005, 0.011));
  store.endRun();
  assert.equal(store.phase, 'result');
  assert.equal(store.result.finishedBelow, undefined);
});

test('a run found by asking the backend has nothing of the one before', async (t) => {
  const { store, saved } = setup(t);
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  store.beginRun();
  store.handleMessage(errors(0.1, 0.1, 0.14));
  store.endRun();
  assert.equal(saved.length, 1);

  apiService.getTppaInfo = async () => ({ Success: true, IsRunning: true });
  await store.fetchInfo();
  assert.equal(store.phase, 'result', 'the plugin is still ending the run');

  t.mock.timers.tick(10_000);
  await store.fetchInfo();
  assert.equal(store.phase, 'measuring');
  assert.equal(store.measurement, null);
  store.endRun();
  assert.equal(saved.length, 1, 'the old result is not saved again');
});

test('a stop or a newer start voids the start on its way', (t) => {
  const { store } = setup(t);
  const first = store.openStart();
  assert.equal(store.phase, 'measuring');
  store.cancelStart();
  assert.equal(first.isCancelled(), true);
  assert.equal(store.phase, 'idle');

  const second = store.openStart();
  first.finish();
  assert.equal(store.isStarting, true, 'the old one does not end the new one');
  assert.equal(first.isCancelled(), true);
  assert.equal(second.isCancelled(), false);
  second.finish();
  assert.equal(store.isStarting, false);
});

test("NINA's message about the end is left out only while the page shows it", (t) => {
  const { store } = setup(t);
  const message = "Total Error is below alignment tolerance.\nTolerance: 1'";
  assert.equal(store.isShownOnPage(message), false);
  store.openPages++;
  assert.equal(store.isShownOnPage(message), true);
  assert.equal(store.isShownOnPage('Plate solve failed'), false);
  assert.equal(store.isShownOnPage(undefined), false);
});
