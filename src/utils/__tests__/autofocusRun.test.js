import test from 'node:test';
import assert from 'node:assert/strict';
import { lastAfFinishTime, wasAfCancelled } from '@/utils/afStatusLog';
import { autofocusResult, describeAutofocusRun, endOfLastRun } from '@/utils/autofocusRun';

const points = (...hfrs) => hfrs.map((HFR, i) => ({ Position: 25024 - i * 6, HFR }));
const hf = (rest) => ({ InProgress: true, InitialHFR: 1.4, Points: [], ...rest });

test('Hocus Focus measures the starting value before the first point', () => {
  assert.equal(
    describeAutofocusRun({ hfRun: hf({ InitialHFR: null }), offsetSteps: 4 }).step,
    'start'
  );
  assert.equal(describeAutofocusRun({ hfRun: hf(), offsetSteps: 4 }).step, 'point');
});

test('counts the points; one without stars is no best value', () => {
  const run = describeAutofocusRun({ hfRun: hf({ Points: points(2.6, 2.2, 0) }), offsetSteps: 4 });
  assert.equal(run.total, 9);
  assert.equal(run.points.length, 3);
  assert.equal(run.best, 2.2);
});

test('the steps of the profile give the number of points', () => {
  const total = (offsetSteps) => describeAutofocusRun({ events: points(5), offsetSteps }).total;
  assert.deepEqual([1, 2, 8].map(total), [3, 5, 17]);
});

test('beyond the expected points the focuser position tells measuring from checking', () => {
  // 25024 ... 25006 are measured
  const at = (position) => {
    const { step, total } = describeAutofocusRun({
      events: points(5, 4, 3, 2),
      offsetSteps: 1,
      position,
    });
    return [step, total];
  };
  assert.deepEqual(at(25000), ['point', 5]);
  assert.deepEqual(at(25030), ['point', 5]);
  assert.deepEqual(at(25010), ['check', 4]);
  assert.deepEqual(at(undefined), ['check', 4]);
});

test('the newest value counts as best before its point arrives', () => {
  assert.equal(describeAutofocusRun({ events: points(3), offsetSteps: 4, lastHfr: 2 }).best, 2);
});

test('Hocus Focus is done only with a final position', () => {
  const over = { InProgress: false, Points: points(2.6) };
  assert.equal(
    describeAutofocusRun({ hfRun: hf({ ...over, FinalFocuserPosition: 25000 }) }).phase,
    'done'
  );
  assert.equal(describeAutofocusRun({ hfRun: hf(over) }).phase, 'failed');
});

test('without Hocus Focus the end comes from log and events', () => {
  assert.equal(describeAutofocusRun({ events: [] }).phase, 'running');
  assert.equal(describeAutofocusRun({ finish: 'complete' }).phase, 'done');
  assert.equal(describeAutofocusRun({ finish: 'failed' }).phase, 'failed');
});

test('the result compares with the position before', () => {
  assert.deepEqual(
    autofocusResult(null, {
      CalculatedFocusPoint: { Position: 25002.4, Value: 1.8 },
      InitialFocusPoint: { Position: 25010 },
      Duration: '00:01:27.4712114',
    }),
    { position: 25002, hfr: 1.8, before: 25010, change: -8, seconds: 87 }
  );
  assert.equal(autofocusResult(null, null), null);
});

test('a cancelled run has ended although no event says so', () => {
  const startTime = '2026-12-23T23:08:34.2040379+01:00';
  const end = (finishLogTime, finishTime = null) =>
    endOfLastRun({ startTime, finishTime, finishLogTime });
  assert.equal(end('2026-12-23T23:08:48.5526'), Date.parse('2026-12-23T22:08:48.552Z'));
  // The line belongs to the run before: this one is going on
  assert.equal(end('2026-12-23T23:07:19.3768'), null);
  assert.equal(end(undefined), null);
  assert.equal(
    end(undefined, '2026-12-23T23:10:13.894+01:00'),
    Date.parse('2026-12-23T22:10:13.894Z')
  );
});

test('a start in UTC, as v3 has it, is not compared with the local time of the log', () => {
  // The run before ended at 23:38:08Z, which the log writes as 00:38:08
  const run = { startTime: '2026-12-26T23:39:15.2085312Z', finishLogTime: '2026-12-27T00:38:08.0' };
  assert.equal(endOfLastRun({ ...run, finishTime: null }), null);
  const finishTime = '2026-12-26T23:41:00Z';
  assert.equal(endOfLastRun({ ...run, finishTime }), Date.parse(finishTime));
});

test('the log tells a cancelled run from a failed one', () => {
  const finish = { kind: 'failed', timestamp: '2026-12-23T23:08:48.5526' };
  const at = (timestamp) => [{ timestamp, message: 'AutoFocus cancelled' }];
  assert.equal(wasAfCancelled(at('2026-12-23T23:08:48.5526'), finish), true);
  assert.equal(wasAfCancelled(at('2026-12-23T22:50:00.0000'), finish), false);
  assert.equal(wasAfCancelled([], finish), false);
  assert.equal(wasAfCancelled(at(finish.timestamp), { ...finish, kind: 'complete' }), false);
});

test('the end of the last run is found after the next one has begun', () => {
  const line = (second, message) => ({ timestamp: `2026-12-23T23:09:${second}.0000`, message });
  const logs = [
    line(30, 'Starting Exposure - 4s'),
    line(12, 'AutoFocus did not complete successfully, so restoring the focuser position to 25000'),
    line(10, 'Moving Focuser to position 25006'),
  ];
  assert.equal(lastAfFinishTime(logs), '2026-12-23T23:09:12.0000');
  assert.equal(lastAfFinishTime([]), null);
});
