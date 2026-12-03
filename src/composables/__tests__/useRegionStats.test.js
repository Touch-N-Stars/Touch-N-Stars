import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { effectScope, nextTick, ref } = await import('vue');
const { default: axios } = await import('axios');
const { rawHttp } = await import('@/services/api/core');
const { setupErrorHandler } = await import('@/utils/errorHandler');
const { useSettingsStore } = await import('@/store/settingsStore');
const { apiStore } = await import('@/store/store');
const { useRegionStats } = await import('@/composables/useRegionStats');
const { loupeFractionRegion } = await import('@/utils/rawImage/regionStats');

// One Pinia for the whole file: apiService caches store references from the first one.
freshPinia();
const settingsStore = useSettingsStore();
settingsStore.connection.ip = '10.0.0.5';
settingsStore.connection.port = 5000;
settingsStore.connection.instances = [];
settingsStore.selectedInstanceId = null;
apiStore().apiPort = 1888;
setupErrorHandler();

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

// Answers each request with respond(config) -> { status, data, headers }. Requests resolve on
// the next macrotask so a test can move the loupe while one is in flight.
function stubAdapter(t, respond, delayMs = 0) {
  const calls = [];
  const adapter = (config) =>
    new Promise((resolve, reject) => {
      calls.push(config);
      const fail = (error) => reject(error);
      config.signal?.addEventListener?.('abort', () =>
        fail(new axios.CanceledError('canceled', 'ERR_CANCELED', config))
      );
      setTimeout(() => {
        if (config.signal?.aborted) return;
        const { status, data, headers = JSON_HEADERS } = respond(config, calls.length);
        const response = { status, statusText: String(status), data, headers, config };
        if (status >= 200 && status < 300) resolve(response);
        else fail(new axios.AxiosError('failed', 'ERR_BAD_RESPONSE', config, null, response));
      }, delayMs);
    });
  const previousRaw = rawHttp.defaults.adapter;
  const previousGlobal = axios.defaults.adapter;
  rawHttp.defaults.adapter = adapter;
  axios.defaults.adapter = adapter;
  t.after(() => {
    rawHttp.defaults.adapter = previousRaw;
    axios.defaults.adapter = previousGlobal;
  });
  return calls;
}

const settle = async (ms = 25) => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, ms));
  await nextTick();
};

// Waits until a condition holds (up to a second), so a busy machine does not fail a test that
// only expects the request to have finished.
const until = async (condition) => {
  for (let waited = 0; waited < 1000 && !condition(); waited += 5) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    await nextTick();
  }
  assert.ok(condition(), 'condition not reached within 1 s');
};

const stat = (count) => ({
  channel: 'X',
  count,
  min: 10,
  max: 65535,
  mean: 100,
  median: 90,
  mad: 5,
  clipLow: 0,
  clipHigh: 0.001,
  countAtMin: 2,
  countAtMax: 17,
});

const reply = (imageId, region = { x: 1680, y: 1180, w: 640, h: 640 }) => ({
  imageId,
  sourceWidth: 4000,
  sourceHeight: 3000,
  bitDepth: 16,
  isBayered: true,
  bayerPattern: 'RGGB',
  region,
  stats: [stat(102400), stat(204800), stat(102400)],
});

const center = { naturalX: 500, naturalY: 375, naturalWidth: 1000, naturalHeight: 750 };
const fractions = (region) => {
  const { fx, fy, fw, fh } = loupeFractionRegion(region);
  return { fx, fy, fw, fh };
};

function mount(t, { url = 'blob:cam', source = { kind: 'prepared' } } = {}) {
  const imageUrl = ref(url);
  const loupe = ref({ active: true, region: null });
  const enabled = ref(true);
  const scope = effectScope();
  const { panel } = scope.run(() =>
    useRegionStats(
      () => imageUrl.value,
      () => source,
      loupe,
      { enabled, debounceMs: 1 }
    )
  );
  t.after(() => scope.stop());
  return { imageUrl, loupe, enabled, panel };
}

test('no request and no overlay until the loupe touches the image', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  const { panel } = mount(t);
  await settle();
  assert.equal(calls.length, 0);
  assert.equal(panel.value, null);
});

test('the loupe region goes out as fractions, without any raw data loaded first', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await nextTick();
  assert.equal(panel.value.status, 'loading');
  await until(() => panel.value.status === 'ready');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://10.0.0.5:5000/api/raw-image/prepared/region-stats');
  assert.deepEqual(Object.keys(calls[0].params), ['fx', 'fy', 'fw', 'fh']);
  assert.equal(calls[0].params.fx, 0.42);
  assert.equal(calls[0].params.fw, 0.16);
  assert.ok(Math.abs(calls[0].params.fy - 0.39333333333333) < 1e-12);
  assert.ok(Math.abs(calls[0].params.fh - 0.21333333333333) < 1e-12);
  assert.equal(panel.value.status, 'ready');
  assert.equal(panel.value.stats.length, 3);
  assert.equal(panel.value.stats[1].count, 2 * panel.value.stats[0].count);
  // The measured pixel region comes from the reply.
  assert.deepEqual(panel.value.region, { x: 1680, y: 1180, w: 640, h: 640 });
});

test('livestack and history sources send their own parameters', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  const region = { ...center, zoomFactor: 4 };
  const { loupe } = mount(t, {
    url: 'blob:ls',
    source: { kind: 'livestack', target: 'M 31', filter: 'RGB' },
  });
  loupe.value = { active: true, region };
  await until(() => calls.length === 1);
  assert.equal(calls[0].url, 'http://10.0.0.5:5000/api/raw-image/livestack/region-stats');
  assert.deepEqual(calls[0].params, { target: 'M 31', filter: 'RGB', ...fractions(region) });

  const history = mount(t, {
    url: 'blob:hist',
    source: { kind: 'history', index: 3, mean: 1.5, median: 2 },
  });
  history.loupe.value = { active: true, region };
  await until(() => calls.length === 2);
  assert.equal(calls[1].url, 'http://10.0.0.5:5000/api/raw-image/history/region-stats');
  assert.deepEqual(calls[1].params, { index: 3, mean: 1.5, median: 2, ...fractions(region) });
});

test('moving the loupe quickly sends only the position it rests on', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  const { loupe } = mount(t);
  for (let i = 0; i < 5; i++) {
    loupe.value = { active: true, region: { ...center, naturalX: 300 + i * 10, zoomFactor: 4 } };
    await nextTick();
  }
  await until(() => calls.length > 0);
  await settle(30);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.fx, (340 - 20) / 1000);
});

test('a move while a request runs aborts it; only the newer reply is shown', async (t) => {
  const calls = stubAdapter(
    t,
    (config) => ({
      status: 200,
      data: reply('prepared-1', { x: Math.round(config.params.fx * 4000), y: 0, w: 1, h: 1 }),
    }),
    20
  );
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 4 } };
  await until(() => calls.length === 1); // debounce over, request in flight
  loupe.value = { active: true, region: { ...center, naturalX: 600, zoomFactor: 4 } };
  await until(() => calls.length === 2 && panel.value?.status === 'ready');
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(panel.value.region.x, (600 - 20) * 4);
});

test('the first reply binds the image; replies for another frame are dropped', async (t) => {
  let imageId = 'prepared-1';
  stubAdapter(t, (config) => ({
    status: 200,
    data: reply(imageId, { x: Math.round(config.params.fx * 4000), y: 0, w: 1, h: 1 }),
  }));
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await until(() => panel.value?.status === 'ready');
  const shown = panel.value.region;

  // The backend moved on to a newer frame that is not on screen yet.
  imageId = 'prepared-2';
  loupe.value = { active: true, region: { ...center, naturalX: 600, zoomFactor: 1 } };
  await until(() => panel.value?.status === 'idle');
  assert.equal(panel.value.stats, null);
  assert.notEqual(shown, null);
});

test('a new image clears the numbers, binds anew and measures the same spot again', async (t) => {
  let imageId = 'prepared-1';
  const calls = stubAdapter(t, () => ({ status: 200, data: reply(imageId) }), 10);
  const { loupe, panel, imageUrl } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await until(() => panel.value?.status === 'ready');

  // A request is in flight for the old image when the new one appears: its reply is dropped.
  loupe.value = { active: true, region: { ...center, naturalX: 501, zoomFactor: 1 } };
  await new Promise((resolve) => setTimeout(resolve, 5));
  imageId = 'prepared-2';
  imageUrl.value = 'blob:cam2';
  await nextTick();
  assert.equal(panel.value.stats, null);
  await until(() => panel.value?.status === 'ready');
  assert.equal(calls.at(-1).params.fx, calls.at(-2).params.fx);
  assert.equal(panel.value.stats.length, 3);
});

test('an older plugin (404/405 without code) hides the overlay for good', async (t) => {
  const calls = stubAdapter(t, () => ({
    status: 404,
    data: '<html>Not Found</html>',
    headers: { 'content-type': 'text/html' },
  }));
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await until(() => panel.value === null);
  loupe.value = { active: true, region: { ...center, naturalX: 600, zoomFactor: 1 } };
  await settle();
  assert.equal(calls.length, 1);
});

test('plugin 1.6.4.0 (pixel-only route, 400 invalid-region) counts as an older plugin', async (t) => {
  const calls = stubAdapter(t, () => ({
    status: 400,
    data: { success: false, code: 'invalid-region', error: 'x, y, w and h are required' },
  }));
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await until(() => panel.value === null);
  loupe.value = { active: true, region: { ...center, naturalX: 600, zoomFactor: 1 } };
  await settle();
  assert.equal(calls.length, 1);
});

test('a backend answering with a page instead of JSON counts as an older plugin', async (t) => {
  stubAdapter(t, () => ({
    status: 200,
    data: '<!doctype html>',
    headers: { 'content-type': 'text/html' },
  }));
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await until(() => panel.value === null);
});

test("the plugin's error codes are shown, not hidden", async (t) => {
  stubAdapter(t, () => ({
    status: 409,
    data: { success: false, code: 'livestack-save-disabled', error: 'x' },
  }));
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await until(() => panel.value?.status === 'livestack-save-disabled');
});

test('nothing with the loupe off, without a source or while disabled', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  const { loupe, enabled, panel } = mount(t);
  loupe.value = { active: false, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value, null);

  const noSource = mount(t, { source: null });
  noSource.loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(noSource.panel.value, null);

  enabled.value = false;
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value, null);
  assert.equal(calls.length, 0);

  enabled.value = true;
  await until(() => panel.value?.status === 'ready');
  assert.equal(calls.length, 1);
});
