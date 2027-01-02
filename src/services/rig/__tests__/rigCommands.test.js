import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';
import { fixture, settle } from '../../../test-helpers/fakeRig.js';

installBrowserGlobals();

const { rawHttp } = await import('@/services/api/core');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { default: liveState } = await import('../liveState.js');
const { sendCommand, RigCommandError, REPEAT_WITHIN_MS } = await import('../rigCommands.js');
const { answerDialog, closeDialog } = await import('../dialogCommands.js');

freshPinia();
apiStore();
const settings = useSettingsStore();

const noAnswer = (code = 'ERR_NETWORK') => Object.assign(new Error('Network Error'), { code });
const refused = (status, data) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status, data } });

/** @param {(attempt: number) => object} answer returns the body, or throws */
function setup(t, answer) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1800000000000 });
  Object.assign(settings.connection, { ip: 'rig', port: 5000 });
  liveState.replace({ session: 's1', topics: {} });
  const requests = [];
  t.mock.method(rawHttp, 'request', async (config) => {
    requests.push(config);
    return { data: await answer(requests.length) };
  });
  return {
    requests,
    async wait(ms) {
      for (let passed = 0; passed < ms; passed += 250) {
        t.mock.timers.tick(250);
        await settle();
      }
    },
  };
}
const failure = (promise) => promise.then(assert.fail, (error) => error);

test('the commands of the dialogs are sent as the contract says', async (t) => {
  const { requests } = setup(t, () => ({}));
  for (const [name, send] of [
    ['answer', () => answerDialog({ id: 'b1f0c2d4e6a8-2' }, 'Cancel')],
    ['close', () => closeDialog({ id: 'b1f0c2d4e6a8-2' })],
  ]) {
    const { method, path, body } = fixture(`commands/dialogs.${name}.json`);
    await send();
    const { data, ...request } = requests.pop();
    assert.deepEqual([request.method, request.url], [method, `http://rig:5000${path}`]);
    assert.deepEqual({ ...data, requestId: '' }, { ...body, requestId: '' });
    // Longer than the plugin itself waits for NINA
    assert.ok(request.timeout > 10000);
  }
  await answerDialog({ id: 'a/b?c' }, '1');
  assert.equal(requests[0].url, 'http://rig:5000/api/v3/dialogs/a%2Fb%3Fc/answer');
});

test('a command returns the result and has a requestId of its own', async (t) => {
  const { requests } = setup(t, () => ({ jobId: 'af-17' }));
  assert.deepEqual(await sendCommand('autofocus', { filter: 'L' }), { jobId: 'af-17' });
  await sendCommand('autofocus');
  await sendCommand('jobs/af-17', undefined, { method: 'DELETE' });
  assert.deepEqual(
    requests.map(({ method }) => method),
    ['POST', 'POST', 'DELETE']
  );
  assert.equal(requests[0].data.filter, 'L');
  // The contract has no body for it.
  assert.equal(requests.pop().data, undefined);
  const ids = requests.map(({ data }) => data.requestId);
  assert.equal(new Set(ids).size, 2);
  ids.forEach((id) => assert.ok(typeof id === 'string' && id.length >= 16 && id.length <= 200));
});

test('a refusal throws code and status and is never repeated', async (t) => {
  let answer;
  const { requests, wait } = setup(t, () => {
    throw answer;
  });
  for (const [status, body, code] of [
    [409, fixture('errors/dialogs.beingAnswered.json'), 'dialogs.beingAnswered'],
    [500, fixture('errors/server.unexpected.json'), 'server.unexpected'],
    // Not the plugin, or one without v3
    [404, '<html>', null],
    [502, null, null],
  ]) {
    answer = refused(status, body);
    const error = failure(sendCommand('x', {}, { repeat: true }));
    await wait(10000);
    const { name, message, ...rest } = await error;
    assert.equal(name, 'RigCommandError');
    assert.ok(message);
    assert.deepEqual([rest.code, rest.status, rest.isObsolete], [code, status, false]);
    assert.equal(requests.splice(0).length, 1);
  }
});

test('without an answer only a command that allows it is repeated, with the same requestId', async (t) => {
  const { requests, wait } = setup(t, (attempt) => {
    if (attempt !== 3) throw noAnswer();
    return { done: true };
  });
  const error = await failure(sendCommand('mount/slew'));
  assert.ok(error instanceof RigCommandError);
  assert.deepEqual([error.code, error.status], [null, null]);
  await wait(10000);
  assert.equal(requests.length, 1);

  const result = sendCommand('x', {}, { repeat: true });
  await wait(5000);
  assert.deepEqual(await result, { done: true });
  assert.equal(requests.length, 3);
  assert.equal(requests[1].data.requestId, requests[2].data.requestId);
  assert.notEqual(requests[0].data.requestId, requests[1].data.requestId);
});

test('three attempts at most, and none once the user no longer expects it', async (t) => {
  let slow = 0;
  const { requests, wait } = setup(t, async () => {
    if (slow) await new Promise((resolve) => setTimeout(resolve, slow));
    throw noAnswer('ECONNABORTED');
  });
  let error = failure(sendCommand('x', {}, { repeat: true }));
  await wait(20000);
  await error;
  assert.equal(requests.splice(0).length, 3);
  slow = REPEAT_WITHIN_MS;
  error = failure(sendCommand('x', {}, { repeat: true }));
  await wait(20000);
  await error;
  assert.equal(requests.length, 1);
});

test('not repeated after the device was asleep during the pause', async (t) => {
  const { requests } = setup(t, () => {
    throw noAnswer();
  });
  const error = failure(sendCommand('x', {}, { repeat: true }));
  await settle();
  // The timer comes late, and the clock says how late
  t.mock.timers.tick(3 * 3600 * 1000);
  await settle();
  assert.deepEqual([(await error).isObsolete, requests.length], [false, 1]);
});

test('the mode is changed while a command is under way: its answer counts', async (t) => {
  let release;
  setup(t, () => new Promise((resolve) => (release = resolve)));
  const answer = sendCommand('dome/slew');
  await settle();
  liveState.forget();
  release({ jobId: 'j1' });
  assert.deepEqual(await answer, { jobId: 'j1' });
});

test('given up by the app, another rig or another session: not repeated', async (t) => {
  let answer = () => {
    throw noAnswer('ERR_CANCELED');
  };
  const { requests, wait } = setup(t, () => answer());
  const run = async (meanwhile) => {
    const error = failure(sendCommand('x', {}, { repeat: true }));
    await settle();
    meanwhile();
    await wait(10000);
    return { times: requests.splice(0).length, isObsolete: (await error).isObsolete };
  };
  assert.deepEqual(await run(() => {}), { times: 1, isObsolete: false });
  answer = () => {
    throw noAnswer();
  };
  const once = { times: 1, isObsolete: true };
  assert.deepEqual(await run(() => (settings.connection.ip = 'other')), once);
  assert.deepEqual(await run(() => liveState.replace({ session: 's2', topics: {} })), once);
  assert.deepEqual(await run(() => liveState.forget()), once);
  assert.equal(liveState.session, null);
  liveState.replace({ session: 's2', topics: {} });
  // The state is only read anew: still the same rig
  assert.equal((await run(() => liveState.release())).times, 3);

  // A late answer, good or bad, says that nothing may follow from it
  for (const outcome of [() => ({}), () => Promise.reject(refused(409, { code: 'a.b' }))]) {
    answer = () => new Promise((resolve) => setTimeout(resolve, 1000)).then(outcome);
    assert.deepEqual(await run(() => (settings.connection.ip += 'x')), once);
  }
});
