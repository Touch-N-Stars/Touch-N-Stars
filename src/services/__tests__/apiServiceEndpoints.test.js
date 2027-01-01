import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { default: axios } = await import('axios');
const { default: apiService } = await import('@/services/apiService');
const { useSettingsStore } = await import('@/store/settingsStore');
const { apiStore } = await import('@/store/store');

// apiService caches its store references from the first active Pinia, so this
// file uses ONE Pinia for all tests and mutates the store state per test.
freshPinia();
const settingsStore = useSettingsStore();
const store = apiStore();

function seedInstance({ ip, port, apiPort }) {
  settingsStore.connection.ip = ip;
  settingsStore.connection.port = port;
  settingsStore.connection.instances = [];
  settingsStore.selectedInstanceId = null;
  store.apiPort = apiPort;
}

function recordGets(t, data = { Success: true }) {
  const calls = [];
  t.mock.method(axios, 'get', async (url, config) => {
    calls.push({ url, config });
    return { status: 200, data };
  });
  return calls;
}

test('the two APIs target different ports: plugin API uses the instance port, Advanced API the handshake apiPort', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const calls = recordGets(t);

  await apiService.fetchTnsPluginVersion(); // TNS plugin API
  await apiService.fetchApiVersion(); // Advanced API (v2)
  await apiService.predictiveFocusStatus();

  assert.equal(calls[0].url, 'http://10.0.0.5:5000/api/version');
  assert.equal(calls[1].url, 'http://10.0.0.5:1888/v2/api/version');
  assert.equal(calls[2].url, 'http://10.0.0.5:5000/api/predictive-focus/status');
});

test('URLs are rebuilt per request - an instance switch redirects every call', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const calls = recordGets(t);

  await apiService.fetchTnsPluginVersion();

  // switchBackend(): endpoint changes, new handshake fills a new apiPort
  seedInstance({ ip: '10.0.0.9', port: 5001, apiPort: 2999 });
  await apiService.fetchTnsPluginVersion();
  await apiService.fetchApiVersion();

  assert.equal(calls[0].url, 'http://10.0.0.5:5000/api/version');
  assert.equal(calls[1].url, 'http://10.0.0.9:5001/api/version');
  assert.equal(calls[2].url, 'http://10.0.0.9:2999/v2/api/version');
});

test('PINS daemon calls hit port 8000 on the selected instance host', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const calls = recordGets(t, []);

  await apiService.getFileDevices();
  assert.equal(calls[0].url, 'http://10.0.0.5:8000/files/devices');
});

test('PINS daemon token prefers the selected instance token over global fallbacks', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  settingsStore.connection.instances = [
    { id: 'a', ip: '10.0.0.5', port: 5000, apiToken: 'instance-a-token' },
  ];
  settingsStore.selectedInstanceId = 'a';
  localStorage.setItem('PINS_API_TOKEN', 'global-token');
  t.after(() => localStorage.removeItem('PINS_API_TOKEN'));

  const calls = recordGets(t, []);
  await apiService.getFileDevices();
  assert.equal(calls[0].config.headers.Authorization, 'Bearer instance-a-token');
});

test('PINS daemon token falls back to the global localStorage token when the instance has none', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  settingsStore.connection.instances = [{ id: 'a', ip: '10.0.0.5', port: 5000 }];
  settingsStore.selectedInstanceId = 'a';
  localStorage.setItem('PINS_API_TOKEN', 'global-token');
  t.after(() => localStorage.removeItem('PINS_API_TOKEN'));

  const calls = recordGets(t, []);
  await apiService.getFileDevices();
  // Documented multi-instance caveat (audit #7): this fallback is shared by
  // ALL instances - only correct when they use the same token.
  assert.equal(calls[0].config.headers.Authorization, 'Bearer global-token');
});

test('deleting a history image is a DELETE by entry id with the file name as cross-check', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const calls = [];
  t.mock.method(axios, 'delete', async (url, config) => {
    calls.push({ url, config });
    return { status: 200, data: { Success: true } };
  });

  await apiService.deleteHistoryImage('3f2b9c6e1d4a4f0b8e7c2a1d5b6e7f80', 'M31_0007.fits');
  await apiService.deleteHistoryImage('a/b');

  assert.equal(
    calls[0].url,
    'http://10.0.0.5:1888/v2/api/image-history/3f2b9c6e1d4a4f0b8e7c2a1d5b6e7f80'
  );
  assert.deepEqual(calls[0].config.params, { filename: 'M31_0007.fits' });
  // The id lands in the path, so it is encoded; without a file name the
  // parameter is omitted entirely.
  assert.equal(calls[1].url, 'http://10.0.0.5:1888/v2/api/image-history/a%2Fb');
  assert.deepEqual(calls[1].config.params, {});
});

test('guider history goes to the Advanced API, with the after cursor as a query parameter', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const calls = recordGets(t);

  await apiService.guiderHistory();
  await apiService.guiderHistory(42);

  assert.equal(calls[0].url, 'http://10.0.0.5:1888/v2/api/equipment/guider/history');
  assert.equal(calls[0].config, undefined);
  assert.equal(calls[1].url, 'http://10.0.0.5:1888/v2/api/equipment/guider/history');
  assert.deepEqual(calls[1].config, { params: { after: 42 } });
});

test('camera and guide camera slot share the same calls on their own route', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const calls = recordGets(t);

  await apiService.startCameraCooling(-10, 5);
  await apiService.guideCameraCool(-10, 5);
  await apiService.startCameraWarming(3);
  await apiService.guideCameraWarm(3);
  await apiService.setBinningMode('2x2');
  await apiService.guideCameraSetBinning('2x2');
  await apiService.cameraAction('info');
  await apiService.guideCameraAction('info');
  await apiService.guideCameraCapture(2, 100);

  const base = 'http://10.0.0.5:1888/v2/api/equipment';
  assert.deepEqual(
    calls.map((c) => [c.url, c.config?.params]),
    [
      [`${base}/camera/cool`, { temperature: -10, minutes: 5 }],
      [`${base}/guidecamera/cool`, { temperature: -10, minutes: 5 }],
      [`${base}/camera/warm`, { minutes: 3 }],
      [`${base}/guidecamera/warm`, { minutes: 3 }],
      [`${base}/camera/set-binning`, { binning: '2x2' }],
      [`${base}/guidecamera/set-binning`, { binning: '2x2' }],
      [`${base}/camera/info`, undefined],
      [`${base}/guidecamera/info`, undefined],
      [
        `${base}/guidecamera/capture`,
        { duration: 2, quality: 80, resize: true, size: '1280x960', gain: 100 },
      ],
    ]
  );
  assert.equal(calls.at(-1).config.timeout, 122000, 'capture waits for the exposure');
});

test('native OnStepX settings go to the plugin server, writes carry their body', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const gets = recordGets(t);
  const posts = [];
  t.mock.method(axios, 'post', async (url, data) => {
    posts.push([url, data]);
    return { status: 200, data: { Success: true } };
  });

  await apiService.getOnStepXSettings();
  await apiService.setOnStepXAltitudeLimits(-10, 85);
  await apiService.setOnStepXMeridianLimits(15, 7.5);
  await apiService.setOnStepXPreferredPierSide('');
  await apiService.setOnStepXHome();

  const base = 'http://10.0.0.5:5000/api/onstepx';
  assert.equal(gets[0].url, `${base}/settings`);
  assert.deepEqual(posts, [
    [`${base}/altitude-limits`, { min: -10, max: 85 }],
    [`${base}/meridian-limits`, { east: 15, west: 7.5 }],
    [`${base}/preferred-pier-side`, { side: '' }],
    [`${base}/set-home`, undefined],
  ]);
});

test('Proxisky UMi settings go to the plugin server, writes carry their body', async (t) => {
  seedInstance({ ip: '10.0.0.5', port: 5000, apiPort: 1888 });
  const gets = recordGets(t);
  const posts = [];
  t.mock.method(axios, 'post', async (url, data) => {
    posts.push([url, data]);
    return { status: 200, data: { Success: true } };
  });

  await apiService.getProxiskySettings();
  await apiService.setProxiskySwitch('StatusLed', false);
  await apiService.setProxiskyRaLimits(95, 90);
  await apiService.setProxiskyDecLimits(120, 130);
  await apiService.setProxiskyAcsThresholds(1000, 2000);
  await apiService.clearProxiskyCollisionCounters();
  await apiService.setProxiskySupervisedGotoTolerance(10);
  await apiService.setProxiskyPid('Ra', { angleKp: 300, angleKi: 200, speedKp: 200, speedKi: 50 });

  const base = 'http://10.0.0.5:5000/api/onstepx/proxisky';
  assert.equal(gets[0].url, base);
  assert.deepEqual(posts, [
    [`${base}/switch`, { setting: 'StatusLed', enabled: false }],
    [`${base}/ra-limits`, { left: 95, right: 90 }],
    [`${base}/dec-limits`, { ccw: 120, cw: 130 }],
    [`${base}/acs-thresholds`, { ra: 1000, dec: 2000 }],
    [`${base}/acs-clear`, undefined],
    [`${base}/supervised-goto-tolerance`, { degrees: 10 }],
    [`${base}/pid`, { axis: 'Ra', angleKp: 300, angleKi: 200, speedKp: 200, speedKi: 50 }],
  ]);
});
