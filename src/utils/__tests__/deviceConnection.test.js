import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const apiService = (await import('@/services/apiService')).default;
const { connectDevice, cancelDeviceConnect } = await import('@/utils/deviceConnection');

// Stubs the API methods given, records their calls and restores the originals afterwards.
async function withApi(stubs, run) {
  const calls = [];
  const original = {};
  for (const [name, impl] of Object.entries(stubs)) {
    original[name] = apiService[name];
    apiService[name] = async (...args) => {
      calls.push(`${name}:${args.join(',')}`);
      return impl(...args);
    };
  }
  try {
    return await run(calls);
  } finally {
    Object.assign(apiService, original);
  }
}

function setupStore(profileInfo = {}) {
  freshPinia();
  const store = apiStore();
  store.profileInfo = profileInfo;
  store.fetchProfilInfos = async () => {};
  return store;
}

const t = (key) => key;
const noRefresh = async () => [];

test('connectDevice connects the picked device by its Id', async () => {
  setupStore();
  await withApi({ cameraAction: () => ({ Success: true }) }, async (calls) => {
    const device = { Id: 'ZWO ASI2600MM', DisplayName: 'ZWO ASI2600MM (INDI)', Category: 'INDI' };
    const result = await connectDevice('cameraAction', device, { t, refreshDevices: noRefresh });
    assert.equal(result.status, 'connected');
    assert.deepEqual(calls, ['cameraAction:connect?to=ZWO%20ASI2600MM']);
  });
});

test('connectDevice throws the backend error when the connect is refused', async () => {
  setupStore();
  await withApi({ focusAction: () => ({ Success: false, Error: 'port busy' }) }, async () => {
    await assert.rejects(
      connectDevice('focusAction', { Id: 'F' }, { t, refreshDevices: noRefresh }),
      /port busy/
    );
  });
});

test('connectDevice asks before the mount and connects nothing when declined', async () => {
  setupStore();
  await withApi({ mountAction: () => ({ Success: true }) }, async (calls) => {
    const declined = await connectDevice(
      'mountAction',
      { Id: 'EQMod' },
      { t, refreshDevices: noRefresh, confirmMount: async () => false }
    );
    assert.equal(declined.status, 'cancelled');
    assert.deepEqual(calls, []);

    const accepted = await connectDevice(
      'mountAction',
      { Id: 'EQMod' },
      { t, refreshDevices: noRefresh, confirmMount: async () => true }
    );
    assert.equal(accepted.status, 'connected');
    assert.deepEqual(calls, ['mountAction:connect?to=EQMod']);
  });
});

test('connectDevice restarts the driver of an OFFLINE device and connects what came back', async () => {
  setupStore({ RotatorSettings: { IndiDriver: 'indi_asi_rotator' } });
  const back = { Id: 'ASI CAA', DisplayName: 'ASI CAA (INDI)', Category: 'INDI' };
  await withApi(
    {
      profileChangeValue: () => ({ Success: true }),
      rotatorAction: () => ({ Success: true, Response: [] }),
    },
    async (calls) => {
      const reloading = [];
      const result = await connectDevice(
        'rotatorAction',
        { Id: 'CAA', DisplayName: 'ASI CAA (INDI) (OFFLINE)', Category: 'OFFLINE' },
        {
          t,
          refreshDevices: async () => [back],
          onReloading: (value) => reloading.push(value),
        }
      );
      assert.equal(result.status, 'connected');
      assert.equal(result.device, back);
      assert.deepEqual(reloading, [true, false]);
      // The new Id goes into the profile, then the connect uses it.
      assert.ok(calls.includes('profileChangeValue:RotatorSettings-Id,ASI CAA'));
      assert.equal(calls.at(-1), 'rotatorAction:connect?to=ASI%20CAA');
    }
  );
});

test('connectDevice stops when an OFFLINE device does not come back', async () => {
  setupStore({ RotatorSettings: { IndiDriver: 'indi_asi_rotator' } });
  await withApi(
    {
      profileChangeValue: () => ({ Success: true }),
      rotatorAction: () => ({ Success: true, Response: [] }),
    },
    async (calls) => {
      const offline = { Id: 'CAA', DisplayName: 'ASI CAA (INDI) (OFFLINE)', Category: 'OFFLINE' };
      const result = await connectDevice('rotatorAction', offline, {
        t,
        refreshDevices: async () => [offline],
      });
      assert.equal(result.status, 'notFound');
      assert.ok(!calls.some((c) => c.startsWith('rotatorAction:connect')));
    }
  );
});

test('cancelDeviceConnect calls the matching cancel endpoint', async () => {
  await withApi({ cameraCancelConnect: () => ({ Success: true }) }, async (calls) => {
    await cancelDeviceConnect('cameraAction');
    assert.deepEqual(calls, ['cameraCancelConnect:']);
  });
  await assert.rejects(cancelDeviceConnect('nopeAction'), /Invalid API method/);
});
