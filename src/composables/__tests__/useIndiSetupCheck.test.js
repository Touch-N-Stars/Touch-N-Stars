import test from 'node:test';
import assert from 'node:assert/strict';
import { FOLLOW_UPS, useIndiSetupCheck } from '../useIndiSetupCheck.js';

const RUNNING = { ServerInstalled: true, ServerState: 'Running' };
const STARTING = { ServerInstalled: true, ServerState: 'Starting' };
const FAILED = { ServerInstalled: true, ServerState: 'Failed' };

// Answers one after the other; the last one stays.
function check(answers, rescan = true) {
  const asked = { count: 0 };
  const next = () => {
    asked.count++;
    return answers.length > 1 ? answers.shift() : answers[0];
  };
  const api = { getINDISetup: async () => next(), rescanINDIDrivers: async () => rescan };
  return { asked, ...useIndiSetupCheck(api, { wait: async () => {} }) };
}

const settled = () => new Promise((done) => setTimeout(done, 5));

test('a plugin that cannot check the setup stays silent', async () => {
  const it = check([null]);
  await it.load();
  assert.equal(it.setup.value, null);
  assert.equal(it.rescanFailed.value, false);
});

test('a failed search is shown and keeps the last known state', async () => {
  const it = check([FAILED, null], false);
  await it.load();
  await it.rescan();
  assert.deepEqual(it.setup.value, FAILED);
  assert.equal(it.rescanFailed.value, true);
  assert.equal(it.busy.value, false);
});

test('the search counts as failed when only the state answers', async () => {
  const it = check([RUNNING], false);
  await it.load();
  await it.rescan();
  assert.equal(it.rescanFailed.value, true);
});

test('the next search that works takes the message away', async () => {
  const it = check([FAILED, null, RUNNING]);
  await it.load();
  await it.rescan();
  assert.equal(it.rescanFailed.value, true);
  await it.rescan();
  assert.equal(it.rescanFailed.value, false);
  assert.deepEqual(it.setup.value, RUNNING);
});

test('a server that still starts is followed until it has started or failed', async () => {
  const it = check([RUNNING, STARTING, null, STARTING, FAILED]);
  await it.load();
  await it.rescan();
  assert.equal(it.setup.value.ServerState, 'Starting');
  await settled();
  assert.deepEqual(it.setup.value, FAILED);
});

test('the follow-up ends after a while, and with the component', async () => {
  const endless = check([STARTING]);
  await endless.load();
  assert.equal(endless.asked.count, 1 + FOLLOW_UPS);

  const gone = check([STARTING]);
  const loading = gone.load();
  gone.dispose();
  await loading;
  assert.equal(gone.asked.count, 1);
  assert.equal(gone.setup.value, null);
});
