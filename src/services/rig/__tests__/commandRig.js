// A rig that takes the commands of v3 and notes them, for the tests of deviceCommands.js,
// cameraCommands.js and areaCommands.js. Test-only code.
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';
import { fixture, settle } from '../../../test-helpers/fakeRig.js';

installBrowserGlobals();

const { default: axios } = await import('axios');
const { rawHttp } = await import('@/services/api/core');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useToastStore } = await import('@/store/toastStore');
const { isAppBackgrounded } = await import('@/utils/appLifecycle');
const { default: liveState } = await import('../liveState.js');

freshPinia();
export const store = apiStore();
export const settings = useSettingsStore();
export const toasts = useToastStore();

export const JOB = 'b1f0c2d4e6a8-1';
export const started = { status: 202, data: { jobId: JOB } };
export const job = (type, state = 'running', more = {}) => ({ id: JOB, type, state, ...more });
export const failed = (type, code, message = 'for the log') =>
  job(type, 'failed', { error: { code, message } });
export const noAnswer = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

let sessions = 0;
/**
 * @param {(request: object) => object} [onRequest] { status, data } of the rig, or throws
 */
export function setup(
  t,
  { mode = 'v3', onRequest = () => ({ status: 200, data: {} }), topics } = {}
) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1800000000000 });
  Object.assign(settings.connection, { ip: `rig${++sessions}`, port: 5000 });
  settings.rigConnectionMode = mode;
  Object.assign(store, { apiPort: 1888, isPINS: false, closeErrorModal: true });
  isAppBackgrounded.value = false;
  toasts.newMessage = false;
  const shown = [];
  t.mock.method(toasts, 'showToast', (toast) => shown.push(toast));
  const session = `session${sessions}`;
  const state = (more = {}) => ({ session, topics: { jobs: [], ...topics }, ...more });
  const rig = {
    // What v3 got, { method, path, body }, and the old addresses
    requests: [],
    old: [],
    // What an old address answers, as the global axios instance hands it on
    oldAnswer: { Success: true, Response: 'old' },
    shown,
    session,
    onRequest,
    jobs: (...jobs) => liveState.change('jobs', jobs),
    /** The complete state is read, as after a resume or while the socket is down. */
    read: (jobs, more) => liveState.replace(state({ topics: { jobs }, ...more })),
    paths: () => rig.requests.map(({ method, path }) => `${method} ${path}`),
    async wait(ms) {
      for (let passed = 0; passed < ms; passed += 500) {
        t.mock.timers.tick(500);
        await settle();
      }
    },
  };
  t.mock.method(rawHttp, 'request', async ({ method, url, data }) => {
    const { pathname, host } = new URL(url);
    const request = { method, path: pathname, body: data, host };
    rig.requests.push(request);
    const answer = await rig.onRequest(request);
    if (answer.status >= 400) {
      throw Object.assign(new Error(`HTTP ${answer.status}`), { response: answer });
    }
    return answer;
  });
  t.mock.method(axios, 'get', async (url) => {
    rig.old.push(new URL(url).pathname + new URL(url).search);
    return { data: rig.oldAnswer };
  });
  liveState.forget();
  if (mode !== 'legacy') liveState.replace(state());
  t.after(() => liveState.forget());
  return rig;
}

/** Whether a promise is still open, and what came of it. */
export function watch(promise) {
  const seen = { isOpen: true };
  promise.then(
    (value) => Object.assign(seen, { isOpen: false, value }),
    (error) => Object.assign(seen, { isOpen: false, error })
  );
  return seen;
}

/**
 * Sends each command and compares it with its fixture.
 * @param {[string, () => Promise<object>, string?, object?][]} commands name of the fixture, how the
 *   app sends it, the job somebody waits for and its result
 */
export async function checkCommands(t, commands) {
  let answer;
  const rig = setup(t, { onRequest: () => answer });
  for (const [name, send, waitsFor, result] of commands) {
    const { method, path, body, status, answer: data } = fixture(`commands/${name}.json`);
    answer = { status, data };
    const sending = watch(send());
    // At once, not after some other question
    assert.equal(rig.requests.length, 1, name);
    await settle();
    const sent = rig.requests.pop();
    assert.deepEqual([sent.method, sent.path], [method, path], name);
    assert.deepEqual({ ...sent.body, requestId: '' }, { ...body, requestId: '' }, name);
    assert.equal(sending.isOpen, Boolean(waitsFor), name);
    if (waitsFor) {
      rig.jobs(job(waitsFor));
      await settle();
      assert.equal(sending.isOpen, true, name);
      rig.jobs(job(waitsFor, 'succeeded', { result }));
      await settle();
    }
    assert.deepEqual([sending.value?.Success, sending.value?.Error], [true, ''], name);
    assert.equal(rig.requests.length, 0, name);
    rig.jobs();
  }
  assert.deepEqual([rig.old, rig.shown], [[], []]);
}
