// Whether the last report on disk is one of a run that found no focus, also once the backend no
// longer says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useAutofocusStore } = await import('@/store/autofocusStore');
const { useLastAutofocus } = await import('@/composables/useLastAutofocus');
const { toAutofocusInfo, toAutofocusRun } = await import('@/services/rig/oldShapes');
const { default: apiService } = await import('@/services/apiService');

/** A time of 2026-12-25; every test has an hour of its own, as the app remembers the reports. */
const at = (hour, minute) => new Date(Date.UTC(2026, 11, 25, hour, minute)).toISOString();

async function openPage(t) {
  freshPinia();
  const rig = { report: null };
  t.mock.method(apiService, 'focuserLastAf', async () => ({
    Success: Boolean(rig.report),
    Response: { Timestamp: rig.report },
  }));
  const store = apiStore();
  store.focuserInfo = { Connected: true };
  /** What the plugin says about the autofocus */
  const say = async (topic) => {
    store.focuserAfInfo = toAutofocusInfo(topic);
    useAutofocusStore().$patch(toAutofocusRun(topic));
    await settle();
  };
  /** A run; `report` is the time of the report it leaves behind, if any. */
  const run = async (startedAt, result, report) => {
    await say({ running: true, run: { startedAt, points: [] } });
    if (report) rig.report = report;
    // As the stop button does it
    store.afCancelled = result === 'canceled';
    await say({ running: false, lastRun: { result, startedAt, points: [] } });
  };
  const open = async () => {
    const { result, unmount } = mountComposable(() => useLastAutofocus());
    t.after(unmount);
    await settle();
    return result;
  };
  return { say, run, open, page: await open() };
}

test('a failed run stays failed after a cancelled one and a restart', async (t) => {
  const { say, run, open, page } = await openPage(t);
  await run(at(1, 0), 'failed', at(1, 5));
  assert.equal(page.failed.value, true);
  await run(at(1, 10), 'canceled');
  assert.equal(page.timestamp.value, at(1, 5));
  assert.equal(page.failed.value, true);
  await say({ running: false });
  assert.equal(page.failed.value, true);
  assert.equal((await open()).failed.value, true);
});

test('a good run counts, also after a cancelled one and a restart', async (t) => {
  const { say, run, page } = await openPage(t);
  await run(at(2, 0), 'failed', at(2, 5));
  await run(at(2, 10), 'succeeded', at(2, 15));
  assert.equal(page.failed.value, false);
  await run(at(2, 20), 'canceled');
  assert.equal(page.failed.value, false);
  await say({ running: false });
  assert.equal(page.failed.value, false);
});

test('a run that fails without a report does not spoil the good one before', async (t) => {
  const { run, page } = await openPage(t);
  await run(at(3, 0), 'succeeded', at(3, 5));
  await run(at(3, 10), 'failed');
  assert.equal(page.failed.value, true);
  await run(at(3, 20), 'canceled');
  assert.equal(page.failed.value, false);
});

test('cancelled in the second attempt: the report is that of the first, which found nothing', async (t) => {
  const { run, page } = await openPage(t);
  await run(at(4, 0), 'canceled', at(4, 5));
  assert.equal(page.failed.value, true);
});
