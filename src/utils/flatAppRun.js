// Flat runs driven by the app, for plugins that cannot run them on their own: one N.I.N.A. request
// after the other, so the app has to stay open. Takes the payload of flatsStore.startServerRun().
import apiService from '@/services/apiService';
import { flatConfigKey, flatLevel } from '@/utils/flatAssistant';

const FAILURE_STATES = ['failed', 'dim', 'bright'];

function requestFlats(mode, config, keepClosed, darkCount) {
  const shared = [
    config.histogramMean / 100,
    config.meanTolerance / 100,
    config.binning,
    config.gain,
    config.offset,
    config.filterId,
  ];
  const { count, minExposure, maxExposure, minBrightness, maxBrightness } = config;
  if (mode === 'AutoBrightness') {
    return apiService.flatAutoBrightness(
      count,
      minBrightness,
      maxBrightness,
      ...shared,
      config.exposureTime,
      keepClosed,
      darkCount
    );
  }
  if (mode === 'SkyFlat') {
    return apiService.flatSkyflat(count, minExposure, maxExposure, ...shared, keepClosed);
  }
  return apiService.flatAutoExposure(
    count,
    minExposure,
    maxExposure,
    ...shared,
    config.brightness,
    keepClosed,
    darkCount
  );
}

/**
 * @param {object} flatsStore
 * @param {{ mode: string, keepClosed: boolean, darkCount: number, filters: object[] }} run
 *        each filter with its name
 */
export async function runFlatsFromApp(flatsStore, run) {
  flatsStore.filterResults = {};
  flatsStore.currentFilterId = run.filters[0].filterId;
  flatsStore.appRun = {
    active: true,
    filters: run.filters.map(({ filterId, name, count }) => ({ filterId, name, count })),
  };
  try {
    if (run.filters.length === 1) await runOne(flatsStore, run);
    else await runSeveral(flatsStore, run);
  } finally {
    flatsStore.currentFilterName = null;
    flatsStore.currentFilterId = null;
    flatsStore.appRun = { ...flatsStore.appRun, active: false };
  }
}

function resultOf(flatsStore, config, { completed, total }) {
  if (total > 0 && completed >= total) return 'success';
  if (flatsStore.workflowStopRequested) return 'stopped';
  const level = flatLevel(flatsStore.currentADU, flatsStore.maxADU, config);
  return level === 'dim' || level === 'bright' ? level : 'failed';
}

async function runOne(flatsStore, { mode, keepClosed, darkCount, filters: [config] }) {
  const status = await flatsStore.runFlatWorkflow({
    request: () => requestFlats(mode, config, keepClosed, darkCount),
    darkCount,
  });
  flatsStore.filterResults[flatConfigKey(config.filterId)] =
    status && flatsStore.lastRun ? resultOf(flatsStore, config, flatsStore.lastRun) : 'failed';
}

async function runSeveral(flatsStore, { mode, keepClosed, darkCount, filters }) {
  // fetchFlatsInfos() follows N.I.N.A.'s own status only for the type 'flats'
  flatsStore.startManagedRun('flats');

  let completed = 0;
  let total = 0;
  const darkJobs = [];

  for (const config of filters) {
    if (flatsStore.workflowStopRequested) break;
    flatsStore.currentFilterName = config.name;
    flatsStore.currentFilterId = config.filterId;

    const response = await requestFlats(mode, config, keepClosed);
    if (response?.Success === false) {
      flatsStore.filterResults[config.filterId] = 'failed';
      total += config.count;
      continue;
    }

    // The long grace keeps a Finished left over from the filter before from ending this one
    const outcome = await flatsStore.waitForCompletion(
      () => apiService.flatassistantAction('status'),
      250,
      { gracePollLimit: 120 }
    );
    completed += outcome.completed;
    total += outcome.total || config.count;

    const result = resultOf(flatsStore, config, outcome);
    flatsStore.filterResults[config.filterId] = result;
    if (result === 'success' && darkCount > 0) {
      const { filterId, binning, gain, offset } = config;
      darkJobs.push({ count: darkCount, filterId, binning, gain, offset });
    }
  }

  const failed = filters.filter((config) =>
    FAILURE_STATES.includes(flatsStore.filterResults[config.filterId])
  );
  const summary = {
    type: 'flats-multi',
    completed,
    total,
    success: total > 0 && completed >= total,
    lastADU: flatsStore.currentADU,
    failedFilterNames: failed.map((config) => config.name),
  };

  // Before the result: its toast would take the place of the question to cover the telescope
  if (darkJobs.length > 0 && !flatsStore.workflowStopRequested) {
    await flatsStore.runDarkSeries(darkJobs, keepClosed);
    // App.vue reports a result only when there was none before
    flatsStore.lastRun = null;
  }
  flatsStore.currentRunType = 'flats-multi';
  flatsStore.lastRun = summary;
}
