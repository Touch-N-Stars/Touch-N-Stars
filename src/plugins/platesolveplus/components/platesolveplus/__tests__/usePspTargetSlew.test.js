import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installBrowserGlobals, freshPinia } from '../../../../../test-helpers/browserEnv.js';
import { apiFailure, apiNetworkFailure } from '../../../../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: apiService } = await import('@/services/apiService');
const { useFramingStore } = await import('@/store/framingStore');
const { useToastStore } = await import('@/store/toastStore');
const { usePspTargetSlew } = await import('../usePspTargetSlew.js');

const TARGET = { name: 'M 31', raDeg: 10.6847, decDeg: 41.2687 };
const IDLE = { action: null, stage: null, message: null, percent: 0 };
const FINISHED = { Success: true, Response: 'Slew finished' };

// answer: what /equipment/mount/slew returns. calls lists what was asked for, in order.
function setup(t, answer) {
  freshPinia();
  const calls = [];
  const toasts = [];
  const progress = { ...IDLE };
  t.mock.method(useToastStore(), 'showToast', (toast) => toasts.push(toast));
  t.mock.method(apiService, 'slewStop', async () => ({ Success: true }));
  t.mock.method(apiService, 'mountAction', async () => ({ Response: { Connected: false } }));
  t.mock.method(apiService, 'slewAndCenter', async (...args) => {
    calls.push(['slew', ...args.slice(0, 4)]);
    return answer();
  });
  const slew = usePspTargetSlew({
    progress,
    resetProgress: () => Object.assign(progress, IDLE),
    center: async () => calls.push(['center']),
    pushLog: () => {},
  });
  return { ...slew, framingStore: useFramingStore(), calls, toasts, progress };
}

const SLEW = ['slew', TARGET.raDeg, TARGET.decDeg, false, false];

test('centers once the mount has arrived', async (t) => {
  const { slewAndCenter, calls, toasts, slewing } = setup(t, () => FINISHED);
  assert.equal(await slewAndCenter(TARGET), true);
  assert.deepEqual(calls, [SLEW, ['center']]);
  assert.deepEqual(toasts, []);
  assert.equal(slewing.value, false);
});

const FAILURES = {
  'a failed slew': () => ({ Success: false, Response: 'Slew failed', Error: '' }),
  'a refused slew': () => apiFailure(409, { Success: false, Error: 'Mount parked' }),
  'an unreachable backend': () => apiNetworkFailure(),
  'a request dropped on app resume': () => ({ Success: false, StatusCode: 499 }),
  'a request that throws, so the store returns null': () => {
    throw new Error('boom');
  },
  'no answer': () => undefined,
  'an answer without a result': () => ({ Response: 'Slew started' }),
};

for (const [name, answer] of Object.entries(FAILURES)) {
  test(`never centers after ${name}`, async (t) => {
    const { slewAndCenter, calls, toasts, progress, slewing } = setup(t, answer);
    assert.equal(await slewAndCenter(TARGET), false);
    assert.deepEqual(calls, [SLEW]);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, 'error');
    assert.ok(toasts[0].title && toasts[0].message);
    assert.doesNotMatch(`${toasts[0].title} ${toasts[0].message}`, /components\.|plugins\./);
    assert.deepEqual(progress, IDLE);
    assert.equal(slewing.value, false);
  });
}

test('the reason of a refusal is shown', async (t) => {
  const { slewAndCenter, toasts } = setup(t, FAILURES['a refused slew']);
  await slewAndCenter(TARGET);
  assert.equal(toasts[0].title, 'Slew failed');
  assert.equal(toasts[0].message, 'Mount parked');
});

for (const stop of ['slewStop', 'cancelSlewAndCenter']) {
  // NINA may answer a slew that was stopped on the way as finished
  for (const Success of [true, false]) {
    test(`never centers after ${stop}, answered with Success ${Success}`, async (t) => {
      let answer;
      const slew = setup(t, () => new Promise((resolve) => (answer = resolve)));
      const running = slew.slewAndCenter(TARGET);
      assert.equal(slew.progress.action, 'slew');
      assert.equal(slew.slewing.value, true);
      await slew.framingStore[stop]();
      answer({ Success });
      assert.equal(await running, false);
      assert.deepEqual(slew.calls, [SLEW]);
      assert.equal(slew.toasts.length, 1);
      assert.equal(slew.toasts[0].type, 'warning');
      assert.deepEqual(slew.progress, IDLE);
    });
  }
}

test('a stop of an earlier slew does not count', async (t) => {
  const { slewAndCenter, framingStore, calls } = setup(t, () => FINISHED);
  await framingStore.slewStop();
  assert.equal(await slewAndCenter(TARGET), true);
  assert.deepEqual(calls, [SLEW, ['center']]);
});

test('no second slew while one is under way, and none without a target', async (t) => {
  let answer;
  const { slewAndCenter, calls } = setup(t, () => new Promise((resolve) => (answer = resolve)));
  assert.equal(await slewAndCenter(null), false);
  const first = slewAndCenter(TARGET);
  assert.equal(await slewAndCenter(TARGET), false);
  answer(FINISHED);
  assert.equal(await first, true);
  assert.deepEqual(calls, [SLEW, ['center']]);
});

test('the page has no way around it', async () => {
  const page = await readFile(
    new URL('../../../views/platesolveplus.vue', import.meta.url),
    'utf8'
  );
  assert.match(page, /usePspTargetSlew\(/);
  assert.doesNotMatch(page, /slewAndCenterRotate|apiService\.slew/);
});
