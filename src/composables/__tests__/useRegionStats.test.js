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
const { useHistogramStore } = await import('@/store/histogramStore');
const { useRegionStats } = await import('@/composables/useRegionStats');

// One Pinia for the whole file: apiService caches store references from the first one.
freshPinia();
const settingsStore = useSettingsStore();
settingsStore.connection.ip = '10.0.0.5';
settingsStore.connection.port = 5000;
settingsStore.connection.instances = [];
settingsStore.selectedInstanceId = null;
apiStore().apiPort = 1888;
const histogramStore = useHistogramStore();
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

// A ready raw-image entry as histogramStore leaves it after loading the container.
function putEntry(url, meta) {
  histogramStore.entries.set(url, {
    ...histogramStore._createEntry({ kind: 'prepared' }),
    status: 'ready',
    meta: {
      version: 1,
      imageId: 'prepared-1',
      width: 1000,
      height: 750,
      sourceWidth: 4000,
      sourceHeight: 3000,
      channels: 3,
      bitDepth: 16,
      isBayered: true,
      bayerPattern: 'RGGB',
      stats: [],
      ...meta,
    },
  });
}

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
  t.after(() => {
    scope.stop();
    histogramStore.clearImageCache(imageUrl.value);
  });
  return { imageUrl, loupe, enabled, panel };
}

test('no request and an empty section until the loupe touches the image', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  putEntry('blob:cam');
  const { panel } = mount(t);
  await settle();
  assert.equal(calls.length, 0);
  assert.equal(panel.value.status, 'idle');
  assert.equal(panel.value.channels, 3);
  assert.equal(panel.value.stats, null);
});

test('the loupe region is mapped to sensor pixels and sent with the source parameters', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  putEntry('blob:cam');
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://10.0.0.5:5000/api/raw-image/prepared/region-stats');
  assert.deepEqual(calls[0].params, { x: 1680, y: 1180, w: 640, h: 640 });
  assert.equal(panel.value.status, 'ready');
  assert.equal(panel.value.stats.length, 3);
  assert.equal(panel.value.stats[1].count, 2 * panel.value.stats[0].count);
  assert.deepEqual(panel.value.region, { x: 1680, y: 1180, w: 640, h: 640 });
});

test('livestack and history sources send their own parameters', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  putEntry('blob:ls');
  const { loupe } = mount(t, {
    url: 'blob:ls',
    source: { kind: 'livestack', target: 'M 31', filter: 'RGB' },
  });
  loupe.value = { active: true, region: { ...center, zoomFactor: 4 } };
  await settle();
  assert.equal(calls[0].url, 'http://10.0.0.5:5000/api/raw-image/livestack/region-stats');
  assert.deepEqual(calls[0].params, {
    target: 'M 31',
    filter: 'RGB',
    x: 1920,
    y: 1420,
    w: 160,
    h: 160,
  });

  putEntry('blob:hist');
  const history = mount(t, {
    url: 'blob:hist',
    source: { kind: 'history', index: 3, mean: 1.5, median: 2 },
  });
  history.loupe.value = { active: true, region: { ...center, zoomFactor: 4 } };
  await settle();
  assert.equal(calls[1].url, 'http://10.0.0.5:5000/api/raw-image/history/region-stats');
  assert.deepEqual(calls[1].params, {
    index: 3,
    mean: 1.5,
    median: 2,
    x: 1920,
    y: 1420,
    w: 160,
    h: 160,
  });
});

test('moving the loupe quickly sends only the position it rests on', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  putEntry('blob:cam');
  const { loupe } = mount(t);
  for (let i = 0; i < 5; i++) {
    loupe.value = { active: true, region: { ...center, naturalX: 300 + i * 10, zoomFactor: 4 } };
    await nextTick();
  }
  await settle(30);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.x, (340 - 20) * 4);
});

test('a move while a request runs aborts it; only the newer reply is shown', async (t) => {
  const calls = stubAdapter(
    t,
    (config) => ({
      status: 200,
      data: reply('prepared-1', { x: config.params.x, y: 0, w: 1, h: 1 }),
    }),
    20
  );
  putEntry('blob:cam');
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 4 } };
  await new Promise((resolve) => setTimeout(resolve, 5)); // debounce over, request in flight
  assert.equal(calls.length, 1);
  loupe.value = { active: true, region: { ...center, naturalX: 600, zoomFactor: 4 } };
  await settle(60);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(panel.value.region.x, (600 - 20) * 4);
});

test('a reply for another frame (stale imageId) is dropped', async (t) => {
  stubAdapter(t, () => ({ status: 200, data: reply('prepared-2') }));
  putEntry('blob:cam', { imageId: 'prepared-1' });
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value.stats, null);
  assert.notEqual(panel.value.status, 'ready');
});

test('stats of the previous frame are not shown once a newer frame is on screen', async (t) => {
  stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  putEntry('blob:cam', { imageId: 'prepared-1' });
  const { loupe, panel, imageUrl } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value.status, 'ready');

  // A new frame arrives; its raw data is still loading, then the backend still answers with
  // the old frame's id.
  putEntry('blob:cam2', { imageId: 'prepared-2' });
  histogramStore.entries.get('blob:cam2').status = 'loading';
  imageUrl.value = 'blob:cam2';
  await settle();
  assert.equal(panel.value, null);
  histogramStore.entries.get('blob:cam2').status = 'ready';
  await settle();
  assert.equal(panel.value.stats, null);
});

test('an older plugin (404/405 without code) hides the section for good', async (t) => {
  const calls = stubAdapter(t, () => ({
    status: 404,
    data: '<html>Not Found</html>',
    headers: { 'content-type': 'text/html' },
  }));
  putEntry('blob:cam');
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value, null);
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
  putEntry('blob:cam');
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value, null);
});

test("the plugin's error codes are shown, not hidden", async (t) => {
  stubAdapter(t, () => ({
    status: 409,
    data: { success: false, code: 'livestack-save-disabled', error: 'x' },
  }));
  putEntry('blob:cam');
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value.status, 'livestack-save-disabled');
});

test('no section for the JPEG fallback of an older plugin, or with the loupe off', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  putEntry('blob:cam', { displayImage: true });
  const { loupe, panel } = mount(t);
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value, null);

  putEntry('blob:cam', {});
  loupe.value = { active: false, region: null };
  await settle();
  assert.equal(panel.value, null);
  assert.equal(calls.length, 0);
});

test('nothing is requested while the histogram panel is closed', async (t) => {
  const calls = stubAdapter(t, () => ({ status: 200, data: reply('prepared-1') }));
  putEntry('blob:cam');
  const { loupe, enabled, panel } = mount(t);
  enabled.value = false;
  loupe.value = { active: true, region: { ...center, zoomFactor: 1 } };
  await settle();
  assert.equal(panel.value, null);
  assert.equal(calls.length, 0);

  enabled.value = true;
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(panel.value.status, 'ready');
});
