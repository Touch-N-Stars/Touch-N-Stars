import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { apiStore } = await import('@/store/store');
const { useSequenceStore } = await import('@/store/sequenceStore');
const { useSequenceV2Store } = await import('@/store/sequenceV2Store');
const { useToastStore } = await import('@/store/toastStore');
const { useSequenceStart } = await import('@/composables/useSequenceStart');
const { default: apiService } = await import('@/services/apiService');

const settle = () => new Promise((resolve) => setImmediate(resolve));

// The disk check answers only when the test says so: the slow connection
function setup(t, { answer = { Success: true }, unsafe = false } = {}) {
  freshPinia();
  // Ready to start, so that only `unsafe` opens the dialog
  const store = apiStore();
  store.mountInfo = { Connected: true };
  store.cameraInfo = { Connected: true };
  if (unsafe) store.safetyInfo = { Connected: true, IsSafe: false };
  t.mock.method(useSequenceV2Store(), 'fetchStatusUpdate', async () => {});
  t.mock.method(useSequenceStore(), 'getSequenceInfo', async () => {});
  t.mock.method(useToastStore(), 'showToast', () => {});
  let answerDisk;
  t.mock.method(apiService, 'fetchImageDisk', () => new Promise((r) => (answerDisk = r)));
  const sent = t.mock.method(apiService, 'sequenceAction', async () => answer);
  const { result, unmount } = mountComposable(() => useSequenceStart(), { plugins: [i18n] });
  t.after(unmount);
  return { ...result, unmount, sent, answerDisk: () => answerDisk(null) };
}
const starts = (sent) => sent.mock.calls.filter(({ arguments: [action] }) => action === 'start');

test('a second tap during the check does not send a second start', async (t) => {
  const { startSequence, starting, sent, answerDisk } = setup(t);
  const first = startSequence();
  assert.equal(starting.value, true, 'locked at once');
  const second = startSequence();
  await settle();
  answerDisk();
  await Promise.all([first, second]);
  assert.equal(starts(sent).length, 1);
  assert.equal(starting.value, false);
});

test('leaving the page during the check starts nothing', async (t) => {
  const { startSequence, sent, answerDisk, unmount } = setup(t);
  const run = startSequence();
  await settle();
  unmount();
  answerDisk();
  await run;
  assert.equal(starts(sent).length, 0);
});

test('leaving during the check with a warning does not wait for an answer forever', async (t) => {
  const { startSequence, starting, preflightWarnings, answerDisk, unmount } = setup(t, {
    unsafe: true,
  });
  const run = startSequence();
  await settle();
  unmount();
  answerDisk();
  await run;
  assert.equal(preflightWarnings.value.length, 0);
  assert.equal(starting.value, false);
});

test('"no" in the dialog and a refusal both unlock the button', async (t) => {
  const { startSequence, starting, preflightWarnings, answerPreflight, sent, answerDisk } = setup(
    t,
    { unsafe: true, answer: apiFailure(409, { Error: 'busy' }) }
  );
  for (const answer of [false, true]) {
    const run = startSequence();
    await settle();
    answerDisk();
    await settle();
    assert.ok(preflightWarnings.value.length > 0);
    assert.equal(starting.value, true, 'locked while the dialog is open');
    answerPreflight(answer);
    await run;
    assert.equal(starting.value, false);
  }
  assert.equal(starts(sent).length, 1);
  assert.equal(useSequenceStore().sequenceRunning, false);
});
