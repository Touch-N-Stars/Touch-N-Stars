import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { freshPinia, installBrowserGlobals } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useLogStore } = await import('@/store/logStore');
const { default: apiService } = await import('@/services/apiService');

test('polls every time but only publishes new log windows, including after a reset', async (t) => {
  freshPinia();
  useSettingsStore().connection.ip = '127.0.0.1';
  apiStore().isBackendReachable = true;
  const store = useLogStore();
  const warnings = t.mock.method(store, 'checkForNewErrorWarnings', () => {});
  t.mock.method(store, 'updateSolvedRotation', () => {});
  let text = '[{"message":"a"},{"message":"b"},{"message":"c"}]';
  const requests = t.mock.method(axios, 'get', async (_url, config) => ({
    data: config.responseType === 'text' ? text : JSON.parse(text),
  }));
  await store.fetchLogInfos();
  const first = store.LogsInfo.logs;
  assert.equal(first.length, 3);
  await store.fetchLogInfos();
  assert.equal(store.LogsInfo.logs, first);
  assert.equal(warnings.mock.callCount(), 1);
  text = text.replace('"b"', '"updated"');
  await store.fetchLogInfos();
  assert.equal(store.LogsInfo.logs[1].message, 'updated');
  store.LogsInfo.logs = [];
  await store.fetchLogInfos();
  assert.equal(store.LogsInfo.logs.length, 3);
  assert.equal(warnings.mock.callCount(), 3);
  assert.equal(requests.mock.callCount(), 4);
  assert.deepEqual(await apiService.getLastLogs(1500, 'INFO'), JSON.parse(text));
});
