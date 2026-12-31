import test from 'node:test';
import assert from 'node:assert/strict';
import {
  meanSigma,
  formatStages,
  savedRunLabel,
  setOptimizerProperty,
  sourcesReady,
} from '../optimizerSources.js';

const runs = ['AF1/attempt01', 'AF2/attempt01', 'AF3/attempt02'];
const replay = (...paths) => ({
  Values: { IsReplay: true, RunCount: paths.length },
  SourcePaths: paths,
});

test('saved run labels put time and attempt first and preserve custom names', () => {
  assert.equal(
    savedRunLabel('Scope-AutoFocus_20250102_203040/attempt01'),
    '2025-01-02 20:30:40 · #01 · Scope'
  );
  assert.equal(savedRunLabel('AutoFocus_20250102_203040\\attempt02'), '2025-01-02 20:30:40 · #02');
  assert.equal(savedRunLabel(runs[0]), runs[0]);
});

test('one saved run and a resumed multi-run selection use the same readiness checks', () => {
  assert.equal(sourcesReady(replay(runs[0]), runs), true);
  assert.equal(sourcesReady(replay(...runs), runs), true);
  assert.equal(sourcesReady(replay(runs[1], runs[0]), runs), true);
  assert.equal(sourcesReady(replay(runs[0], null), runs), false);
  assert.equal(sourcesReady(replay(runs[0], runs[0]), runs), false);
  const sameFolder = [runs[0], runs[0].toLowerCase()];
  assert.equal(sourcesReady(replay(...sameFolder), sameFolder), false);
  assert.equal(sourcesReady(replay(...runs), runs.slice(1)), false);
  assert.equal(sourcesReady(replay(), runs), false);
  const resizing = replay(runs[0]);
  resizing.Values.RunCount = 2;
  assert.equal(sourcesReady(resizing, runs), false);
});

test('Live requires one sweep and an idle sequence, regardless of saved paths', () => {
  const state = { Values: { IsLive: true, RunCount: 3 } };
  assert.equal(sourcesReady(state, []), false);
  state.Values.RunCount = 1;
  assert.equal(sourcesReady(state, []), true);
  state.SequenceRunning = true;
  assert.equal(sourcesReady(state, []), false);
});

test('switching to Live resets the shared RunCount before changing mode', async () => {
  const calls = [];
  const api = {
    async setProperty(name, value) {
      calls.push([name, value]);
      return { Values: { [name]: value } };
    },
  };
  await setOptimizerProperty(api, replay(...runs), 'SourceMode', 'Live');
  assert.deepEqual(calls, [
    ['RunCount', 1],
    ['SourceMode', 'Live'],
  ]);
});

test('a refused or unconfirmed reset never switches to Live', async () => {
  for (const response of [{ Success: false, Error: 'busy' }, replay(...runs)]) {
    const api = {
      async setProperty(name) {
        assert.equal(name, 'RunCount');
        return response;
      },
    };
    assert.equal(await setOptimizerProperty(api, replay(...runs), 'SourceMode', 'Live'), response);
  }
});

test('atomic live switch sends only the requested mode and current revision', async () => {
  const calls = [];
  const state = { ...replay(...runs), AtomicLiveSwitch: true, Revision: 'abc-3' };
  const api = { setProperty: (...args) => calls.push(args) };
  await setOptimizerProperty(api, state, 'SourceMode', 'Live');
  assert.deepEqual(calls, [['SourceMode', 'Live', 'abc-3']]);
});

test('mean precision covers the entire group and preserves missing measurements', () => {
  const rows = [
    { CurrentSigma: 2, ResultSigma: 1.5 },
    { CurrentSigma: 3, ResultSigma: null },
  ];
  assert.equal(meanSigma(rows, 'CurrentSigma'), 2.5);
  assert.equal(meanSigma(rows, 'ResultSigma'), null);
  assert.equal(meanSigma([], 'ResultSigma'), null);
  const format = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2 });
  assert.equal(formatStages([2, null, 1.5, NaN], format), '2,00 → — → 1,50 → —');
  assert.equal(formatStages([0, 25], new Intl.NumberFormat('en')), '0 → 25');
});
