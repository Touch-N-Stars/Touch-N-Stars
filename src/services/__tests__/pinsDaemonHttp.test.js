import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
freshPinia();

const { AxiosError, default: axios } = await import('axios');
const { setupErrorHandler } = await import('@/utils/errorHandler');
const { pinsDaemonHttp, daemonErrorDetail, isCanceledRequest, networkRequestUnanswered } =
  await import('@/services/pinsDaemonHttp');
const { default: apiPinsService } = await import('@/services/apiPinsService');
const { pollJobUntilFinished } = await import('@/components/pins/composables/pinsJobPolling');
const { useSettingsStore } = await import('@/store/settingsStore');

useSettingsStore().connection.ip = '10.0.0.25';
// The app installs the global interceptor that turns failures into mock responses. The daemon
// client must reject anyway, so every test here runs with it in place.
setupErrorHandler();

function answerWith(respond) {
  const previous = pinsDaemonHttp.defaults.adapter;
  const calls = [];
  pinsDaemonHttp.defaults.adapter = async (config) => {
    calls.push(config);
    return respond(config);
  };
  return { calls, restore: () => (pinsDaemonHttp.defaults.adapter = previous) };
}

function httpFailure(status, data) {
  return (config) => {
    throw new AxiosError(
      `Request failed with status code ${status}`,
      AxiosError.ERR_BAD_REQUEST,
      config,
      {},
      { status, statusText: '', data, headers: {}, config }
    );
  };
}

test('a job the daemon does not know rejects with 404 instead of resolving a mock', async (t) => {
  const daemon = answerWith(httpFailure(404, { detail: 'Job not found' }));
  t.after(daemon.restore);

  await assert.rejects(apiPinsService.getPinsDaemonJob('gone'), (error) => {
    assert.equal(error.response.status, 404);
    assert.equal(error.message, 'Job not found (HTTP 404)');
    return true;
  });
  assert.equal(daemon.calls[0].url, 'http://10.0.0.25:8000/jobs/gone');
  assert.match(daemon.calls[0].headers.Authorization, /^Bearer /);
});

test('the global axios still resolves failures, so other backends keep their contract', async (t) => {
  const previous = axios.defaults.adapter;
  axios.defaults.adapter = httpFailure(404, { detail: 'nope' });
  t.after(() => (axios.defaults.adapter = previous));

  const response = await axios.get('http://10.0.0.25:1888/v2/api/whatever');
  assert.equal(response.data.Success, false);
  assert.equal(response.data.StatusCode, 404);
});

test('a refused save rejects, so the screen cannot report it as saved', async (t) => {
  const daemon = answerWith(
    httpFailure(422, {
      detail: [{ msg: 'password too short' }, { msg: 'channel not allowed' }],
    })
  );
  t.after(daemon.restore);

  await assert.rejects(
    apiPinsService.setPinsHotspotSettings({ password: 'x' }),
    /password too short; channel not allowed \(HTTP 422\)/
  );
});

test('a lost job ends the shared job poll at once instead of after four minutes', async (t) => {
  const daemon = answerWith(httpFailure(404, { detail: 'Job not found' }));
  t.after(daemon.restore);

  await assert.rejects(pollJobUntilFinished('gone', { intervalMs: 1 }), /Job not found/);
  assert.equal(daemon.calls.length, 1);
});

test('successful answers pass through unchanged', async (t) => {
  const daemon = answerWith((config) => ({
    data: { enabled: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));
  t.after(daemon.restore);

  assert.deepEqual(await apiPinsService.getPinsSambaStatus(), { enabled: true });
});

test('daemonErrorDetail reads string and validation-list details', () => {
  assert.equal(daemonErrorDetail({ detail: 'Not enough free storage' }), 'Not enough free storage');
  assert.equal(daemonErrorDetail({ detail: [{ msg: 'a' }, 'b', {}] }), 'a; b');
  assert.equal(daemonErrorDetail({ detail: { jobId: 'x' } }), '');
  assert.equal(daemonErrorDetail('<html>'), '');
  assert.equal(daemonErrorDetail(null), '');
});

test('only a request without any answer counts as unanswered', () => {
  const noAnswer = new AxiosError('timeout of 10000ms exceeded', AxiosError.ECONNABORTED);
  const answered = Object.assign(new Error('HTTP 409'), { response: { status: 409 } });
  const canceled = new AxiosError('canceled', AxiosError.ERR_CANCELED);

  assert.equal(networkRequestUnanswered(noAnswer), true);
  assert.equal(networkRequestUnanswered(answered), false);
  assert.equal(networkRequestUnanswered(canceled), false);
  assert.equal(networkRequestUnanswered(null), false);
  assert.equal(isCanceledRequest(canceled), true);
});
