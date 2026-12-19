import assert from 'node:assert/strict';
import test from 'node:test';
import { sameGuidePlot } from '../sameGuidePlot.js';

const plot = {
  HistorySize: 2,
  MinY: -2,
  MaxY: 2,
  GuideSteps: [{ Id: 1 }, { Id: 2 }, { Id: 3 }],
};

test('only identical visible steps can skip a chart update', () => {
  assert.equal(sameGuidePlot(null, plot), false);
  const next = structuredClone(plot);
  next.GuideSteps.shift();
  next.GuideSteps[0].timestamp = 123;
  assert.equal(sameGuidePlot(plot, next), true);
  next.GuideSteps.pop();
  assert.equal(sameGuidePlot(plot, next), false);
  next.GuideSteps.length = 0;
  assert.equal(sameGuidePlot(plot, next), false);
  assert.equal(sameGuidePlot(next, structuredClone(next)), true);
});

test('axis changes and corrections to any plotted field invalidate the chart', () => {
  for (const key of ['HistorySize', 'MinY', 'MaxY']) {
    assert.equal(sameGuidePlot(plot, { ...plot, [key]: 5 }), false, key);
  }
  for (const key of [
    'Id',
    'RADuration',
    'DECDuration',
    'RADistanceRawDisplay',
    'DECDistanceRawDisplay',
    'Dither',
  ]) {
    const changed = structuredClone(plot);
    changed.GuideSteps[1][key] = 42;
    assert.equal(sameGuidePlot(plot, changed), false, key);
  }
});
