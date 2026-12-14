import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScope } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { default: apiPinsService } = await import('@/services/apiPinsService');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { usePinsJobRunner } = await import('../usePinsJobRunner.js');
const { usePinsWifi, stationaryModeFromBackend } = await import('../usePinsWifi.js');

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

// What the daemon answers on GET /wifi/status and /wifi/mode in the three situations
const HOME_WIFI = {
  status: {
    connected: true,
    connections: [
      { role: 'client', connected: true, ssid: 'Home' },
      { role: 'hotspot', connected: true, ssid: 'Hotspot' },
    ],
  },
  mode: { desiredMode: 'auto', observedMode: 'dual' },
};
const HOTSPOT_ONLY = {
  status: { connected: false, connections: [{ role: 'hotspot', connected: true }] },
  mode: { desiredMode: 'hotspot', observedMode: 'hotspot' },
};
const AUTO_NO_HOME_WIFI = {
  status: { connected: false, connections: [{ role: 'hotspot', connected: true }] },
  mode: { desiredMode: 'auto', observedMode: 'hotspot' },
};

test('the daemon state maps onto the stationary switch', () => {
  assert.equal(stationaryModeFromBackend(HOME_WIFI.status, HOME_WIFI.mode), true);
  assert.equal(stationaryModeFromBackend(HOTSPOT_ONLY.status, HOTSPOT_ONLY.mode), false);
  assert.equal(stationaryModeFromBackend(AUTO_NO_HOME_WIFI.status, AUTO_NO_HOME_WIFI.mode), null);
  // A single-radio rig on its home network reports "client"
  assert.equal(
    stationaryModeFromBackend({}, { desiredMode: 'auto', observedMode: 'client' }),
    true
  );
  // Older daemons without mode fields leave the choice to the user
  assert.equal(stationaryModeFromBackend({ connected: true }, null), null);
  assert.equal(stationaryModeFromBackend(null, null), null);
});

/** The Network tab's Wi-Fi logic against a scripted daemon; `rig.state` is what it reports. */
function setup(t, initial) {
  freshPinia();
  const rig = { state: initial, modeRequests: [] };
  t.mock.method(apiPinsService, 'getPinsWifiStatus', async () => rig.state.status);
  t.mock.method(apiPinsService, 'getPinsWifiMode', async () => rig.state.mode);
  t.mock.method(apiPinsService, 'scanPinsWifi', async () => []);
  t.mock.method(apiPinsService, 'getPinsDhcpClients', async () => ({ clients: [] }));
  t.mock.method(apiPinsService, 'getPinsWifiAdapters', async () => ({ adapters: [] }));
  t.mock.method(apiPinsService, 'getPinsWifiInterfaces', async () => ({}));
  t.mock.method(apiPinsService, 'setPinsWifiMode', async (mode) => {
    rig.modeRequests.push(mode);
    return {};
  });

  useSettingsStore().connection.ip = '10.0.0.1';
  const scope = effectScope();
  const wifi = scope.run(() =>
    usePinsWifi({ t: (key) => key, runner: usePinsJobRunner({ t: (key) => key }) })
  );
  t.after(async () => {
    // The status poller only stops on unmount or when PINS goes away; there is no component
    apiStore().isPINS = false;
    await settle();
    scope.stop();
  });

  return {
    rig,
    wifi,
    // App start: PINS detected, the tab reads the daemon
    async start() {
      apiStore().isPINS = true;
      await settle();
    },
    // A later status read (the 10 s poll; a scan reads the status first, too)
    async readStatus() {
      await wifi.scanWifi();
      await settle();
    },
  };
}

test('on a home Wi-Fi the switch is on after an app start, without touching it', async (t) => {
  const { wifi, start } = setup(t, HOME_WIFI);
  await start();
  assert.equal(wifi.stationaryMode.value, true);
});

test('with the rig set to its field hotspot the switch is off after an app start', async (t) => {
  const { wifi, start } = setup(t, HOTSPOT_ONLY);
  wifi.stationaryMode.value = true; // left over from before
  await start();
  assert.equal(wifi.stationaryMode.value, false);
});

test('switching on to pick a network is not undone by the next status read', async (t) => {
  const { wifi, start, readStatus } = setup(t, HOTSPOT_ONLY);
  await start();

  wifi.toggleStationary(true);
  await readStatus();

  assert.equal(wifi.stationaryMode.value, true);
});

test('joining a home Wi-Fi turns the switch on', async (t) => {
  const { rig, wifi, start, readStatus } = setup(t, AUTO_NO_HOME_WIFI);
  await start();
  assert.equal(wifi.stationaryMode.value, false, 'undecided: the default stays');

  rig.state = HOME_WIFI;
  await readStatus();
  assert.equal(wifi.stationaryMode.value, true);
});

test('switching off on a home Wi-Fi asks first and changes nothing until confirmed', async (t) => {
  const { rig, wifi, start } = setup(t, HOME_WIFI);
  await start();

  wifi.toggleStationary(false);

  assert.equal(wifi.showDisconnectWifiModal.value, true, 'the disconnect question is shown');
  assert.equal(wifi.stationaryMode.value, true, 'the switch still shows the daemon state');
  assert.deepEqual(rig.modeRequests, [], 'no network change without confirmation');
});

test('switching off without a home Wi-Fi just hides the section', async (t) => {
  const { rig, wifi, start } = setup(t, AUTO_NO_HOME_WIFI);
  await start();
  wifi.toggleStationary(true);
  await settle();

  wifi.toggleStationary(false);

  assert.equal(wifi.stationaryMode.value, false);
  assert.equal(wifi.showDisconnectWifiModal.value, false);
  assert.deepEqual(rig.modeRequests, []);
});
