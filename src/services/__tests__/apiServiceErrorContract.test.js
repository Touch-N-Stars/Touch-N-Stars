// The error contract of the apiService facade: with the app's global axios interceptor installed,
// a failed request makes most methods RESOLVE (with { Success: false, StatusCode, Error } or a
// value derived from it), and only the snapshotted ones reject. Code written against the wrong
// assumption has dead error handling - see the lint rule tns/no-dead-axios-catch, which reads
// the same snapshot to know which apiService calls really reject.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { probeApiServiceFailures } from '../../test-helpers/apiErrorContract.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';
import { freshPinia } from '../../test-helpers/browserEnv.js';

const snapshot = JSON.parse(
  readFileSync(new URL('./apiServiceErrorContract.snapshot.json', import.meta.url), 'utf8')
);

test('exactly the snapshotted apiService methods reject when their request fails', async () => {
  const { rejecting } = await probeApiServiceFailures();
  assert.deepEqual(
    rejecting,
    snapshot.rejectsOnFailedRequest,
    'The set of rejecting apiService methods changed. Callers of a method that switched sides ' +
      'need their error handling checked. If intentional, regenerate the snapshot with:\n' +
      '  node --import ./scripts/test-loader.mjs scripts/dump-api-error-contract.mjs'
  );
});

test('a failed request on the global instance resolves to what apiFailure() fakes', async (t) => {
  const { default: axios } = await import('axios');
  const { setupErrorHandler } = await import('@/utils/errorHandler');
  freshPinia();
  setupErrorHandler();
  const body = { Success: false, Error: 'Camera is busy', StatusCode: 500 };
  const previous = axios.defaults.adapter;
  axios.defaults.adapter = async (config) => {
    const response = { status: 500, statusText: '500', data: body, headers: {}, config };
    throw new axios.AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, null, response);
  };
  t.after(() => {
    axios.defaults.adapter = previous;
  });

  // Plain axios rather than an apiService method: core.js caches the Pinia stores of the probe
  // above, which are disposed by now. Methods built on simpleGetRequest return exactly this data.
  const response = await axios.get('http://127.0.0.1:9/v2/api/equipment/camera/info');
  assert.deepEqual(response.data, apiFailure(500, body));
});
