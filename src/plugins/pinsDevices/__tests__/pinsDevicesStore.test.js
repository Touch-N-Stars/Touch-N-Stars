import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { default: apiService } = await import('@/services/apiService');
const { usePinsDeviceStore } = await import('@/plugins/pinsDevices/store/pinsDevicesStore');

const NONE = 'not connected';
const ok = (Response) => ({ Success: true, Response });
const NOT_FOUND = { Success: false, StatusCode: 404, Error: 'PowerBox device not connected' };

// Backend with a box that can be connected and disconnected behind the back of the app
function backend(t) {
  const state = { box: 'box-1', meteo: NONE, reachable: true, infoCalls: 0 };
  const ports = () => ok({ MaxPorts: 1, Ports: [{ Index: 0, Enabled: true, Current: 1.5 }] });
  const answers = {
    getPinsDevices: () => ok({ powerBox: state.box, meteoStation: state.meteo, lensControl: NONE }),
    getPinsDevicePowerbox: () => {
      state.infoCalls++;
      return ok({ Name: state.box, Connected: true });
    },
    getPinsDevicePowerboxStatus: () => ok({ Rail12V: 12.5, Temperature: 7 }),
    getPinsDevicePowerPorts: ports,
    getPinsDeviceUsbPorts: ports,
    getPinsDeviceDewPorts: ports,
    getPinsDeviceBuckPorts: () => ok({ Index: 0, SetVoltage: 5 }),
    getPinsDevicePwmPorts: () => ok({ Index: 0 }),
    getPinsDeviceWiFi: () => ok({ SSID: 'home' }),
    getMeteoStationInfo: () => ok({ Name: 'meteo' }),
    getMeteoStationStatus: () => ok({ Temperature: 3 }),
  };
  for (const [name, answer] of Object.entries(answers)) {
    assert.equal(typeof apiService[name], 'function', name);
    const needsBox = name.startsWith('getPinsDevice') && name !== 'getPinsDevices';
    t.mock.method(apiService, name, async () => {
      if (!state.reachable) return { Success: false, StatusCode: 500, Error: 'Network Error' };
      return needsBox && state.box === NONE ? NOT_FOUND : answer();
    });
  }
  return state;
}

async function connectedStore() {
  freshPinia();
  const store = usePinsDeviceStore();
  await store.loadAllData();
  assert.equal(store.powerboxStatus.Rail12V, 12.5);
  assert.equal(store.powerPorts.Ports.length, 1);
  return store;
}

test('a box disconnected elsewhere loses its values with the next poll', async (t) => {
  const server = backend(t);
  const store = await connectedStore();
  server.box = NONE;
  await store.pollConnectedDevices();

  assert.equal(store.isPowerboxConnected, false);
  assert.equal(store.powerboxStatus.Rail12V, 0);
  assert.equal(store.powerboxInfo.Name, '');
  for (const kind of ['powerPorts', 'usbPorts', 'dewPorts', 'buckPorts', 'pwmPorts']) {
    assert.deepEqual(store[kind], { MaxPorts: 0, Ports: [] }, kind);
  }
});

test('a box connected again elsewhere shows up without reopening the page', async (t) => {
  const server = backend(t);
  const store = await connectedStore();
  server.box = NONE;
  await store.pollConnectedDevices();
  server.box = 'box-2';
  await store.pollConnectedDevices();

  assert.equal(store.isPowerboxConnected, true);
  assert.equal(store.powerboxInfo.Name, 'box-2');
  assert.equal(store.powerPorts.Ports[0].Current, 1.5);
});

test('the other devices keep their values', async (t) => {
  const server = backend(t);
  server.meteo = 'meteo-1';
  const store = await connectedStore();
  server.box = NONE;
  await store.pollConnectedDevices();

  assert.equal(store.isMeteostationConnected, true);
  assert.equal(store.meteoStationInfo.Name, 'meteo');
  assert.equal(store.meteoStationStatus.Temperature, 3);
});

test('a backend that does not answer changes nothing', async (t) => {
  const server = backend(t);
  const store = await connectedStore();
  server.reachable = false;
  await store.pollConnectedDevices();

  assert.equal(store.isPowerboxConnected, true);
  assert.equal(store.powerboxStatus.Rail12V, 12.5);
});

test('polling an unchanged box neither reloads its info nor hides an error', async (t) => {
  const server = backend(t);
  const store = await connectedStore();
  const calls = server.infoCalls;
  store.error = 'refused';
  await store.pollConnectedDevices();

  assert.equal(server.infoCalls, calls);
  assert.equal(store.error, 'refused');
});

test('a refused command is shown until the next command', async (t) => {
  backend(t);
  const store = await connectedStore();
  const answer = t.mock.method(apiService, 'setPinsDevicePowerPortState', async () => ({
    Success: false,
    StatusCode: 409,
    Error: 'The device did not take the change',
  }));
  assert.equal(await store.setPowerPortState(0, false), false);
  assert.equal(store.error, 'The device did not take the change');
  assert.equal(store.powerPorts.Ports[0].Enabled, true);

  answer.mock.mockImplementation(async () => ok({ Index: 0, Enabled: false }));
  assert.equal(await store.setPowerPortState(0, false), true);
  assert.equal(store.error, null);
  assert.equal(store.powerPorts.Ports[0].Enabled, false);
});
