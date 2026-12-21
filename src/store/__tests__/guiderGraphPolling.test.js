import test from 'node:test';
import assert from 'node:assert/strict';
import { freshPinia, installBrowserGlobals } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();
const { apiStore } = await import('@/store/store');
const { useGuiderStore } = await import('@/store/guiderStore');
const { useStatusBarStore } = await import('@/store/statusBarStore');
const { default: apiService } = await import('@/services/apiService');
const { apiFailure, apiNetworkFailure } = await import('@/test-helpers/apiFailure');

test('a failed graph poll keeps the last graph, the next good one replaces it', async (t) => {
  freshPinia();
  apiStore().isBackendReachable = true;
  useStatusBarStore().setGraphStage('compact');
  const store = useGuiderStore();
  let answer;
  t.mock.method(apiService, 'guiderAction', async () => answer);

  answer = { Success: true, Response: { HistorySize: 20, GuideSteps: [{ Id: 1 }] } };
  await store.fetchGraphInfos();
  const shown = store.chartInfo;
  assert.equal(shown.GuideSteps.length, 1);

  for (answer of [apiFailure(500), apiNetworkFailure()]) {
    await store.fetchGraphInfos();
    assert.equal(store.chartInfo, shown);
  }

  // A cleared history is a valid answer and has to empty the graph.
  answer = { Success: true, Response: { HistorySize: 20, GuideSteps: [] } };
  await store.fetchGraphInfos();
  assert.deepEqual(store.chartInfo.GuideSteps, []);
});

test('the RMS strip skips the guide history until the chart opens', async (t) => {
  freshPinia();
  apiStore().isBackendReachable = true;
  const bar = useStatusBarStore();
  const store = useGuiderStore();
  const request = t.mock.method(apiService, 'guiderAction', async () => null);
  bar.openPanel('guider');
  await store.fetchGraphInfos();
  assert.equal(request.mock.callCount(), 0);
  bar.stepGraphStage(1);
  await store.fetchGraphInfos();
  assert.equal(request.mock.callCount(), 1);
  bar.stepGraphStage(-1);
  await store.fetchGraphInfos();
  assert.equal(request.mock.callCount(), 1);
});
