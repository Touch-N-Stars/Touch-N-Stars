import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
freshPinia();
const { setupErrorHandler } = await import('@/utils/errorHandler');
const { default: apiPinsService } = await import('@/services/apiPinsService');
setupErrorHandler();

const CHANGES = {
  setMcpSettings: () => apiPinsService.setMcpSettings({ Control: true }),
  createMcpToken: () => apiPinsService.createMcpToken(),
  removeMcpToken: () => apiPinsService.removeMcpToken(),
};

function answerWith(t, adapter) {
  const previous = axios.defaults.adapter;
  axios.defaults.adapter = adapter;
  t.after(() => {
    axios.defaults.adapter = previous;
  });
}

// The app's interceptor turns both into a resolved answer with Success: false.
test('a refused MCP change rejects with the reason of PINS', async (t) => {
  answerWith(t, async (config) => {
    const data = { Success: false, Error: 'Control needs a token', StatusCode: 409 };
    const response = { status: 409, statusText: '409', data, headers: {}, config };
    throw new axios.AxiosError('failed', 'ERR_BAD_REQUEST', config, null, response);
  });
  for (const [name, change] of Object.entries(CHANGES)) {
    await assert.rejects(change, { message: 'Control needs a token' }, name);
  }
});

test('an MCP change rejects when PINS does not answer', async (t) => {
  answerWith(t, async (config) => {
    throw new axios.AxiosError('timeout of 10000ms exceeded', 'ECONNABORTED', config);
  });
  for (const [name, change] of Object.entries(CHANGES)) {
    await assert.rejects(change, /timeout of 10000ms/, name);
  }
  assert.equal(await apiPinsService.getMcpSettings(), null);
});

test('an MCP change returns the new settings', async (t) => {
  answerWith(t, async (config) => ({
    status: 200,
    statusText: 'OK',
    data: { Success: true, Response: { Control: true } },
    headers: {},
    config,
  }));
  assert.deepEqual(await apiPinsService.setMcpSettings({ Control: true }), { Control: true });
});
