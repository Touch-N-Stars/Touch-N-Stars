import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const apiService = (await import('@/services/apiService')).default;
const apiPinsService = (await import('@/services/apiPinsService')).default;
const { connectDevice, cancelDeviceConnect } = await import('@/utils/deviceConnection');

// Stubs the API methods given, records their calls and restores the originals afterwards.
async function withApi(stubs, run) {
  const calls = [];
  const original = {};
  for (const [name, impl] of Object.entries(stubs)) {
    original[name] = apiService[name];
    apiService[name] = async (...args) => {
      // Without the axios config some calls carry (covered by deviceConnectionToasts.test.js)
      calls.push(`${name}:${args.filter((arg) => typeof arg !== 'object').join(',')}`);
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

// The mount on pins' native OnStepX driver, the focuser on the INDI OnStep driver over USB
// GET /api/indi/properties as the Pi answers it: the snapshot names the running driver
function mockRunningDrivers(ctx, driversByDevice) {
  ctx.mock.method(apiPinsService, 'getINDIProperties', async (device) => ({
    Success: true,
    Response: driversByDevice[device]
      ? [{ Device: device, DriverExec: driversByDevice[device], Properties: [] }]
      : [],
  }));
}

const ONSTEPX_PROFILE = {
  TelescopeSettings: { Id: 'OnStepX' },
  FocuserSettings: {
    Id: 'LX200 OnStep',
    IndiDriver: 'indi_lx200_OnStep',
    IndiConnectionMode: 'CONNECTION_SERIAL',
  },
};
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
      const recovering = [];
      const result = await connectDevice(
        'rotatorAction',
        { Id: 'CAA', DisplayName: 'ASI CAA (INDI) (OFFLINE)', Category: 'OFFLINE' },
        {
          t,
          refreshDevices: async () => [back],
          onRecovering: (kind) => recovering.push(kind),
        }
      );
      assert.equal(result.status, 'connected');
      assert.equal(result.device, back);
      assert.deepEqual(recovering, ['indi', null]);
      assert.ok(calls.includes('profileChangeValue:RotatorSettings-IndiDriver,None'));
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
      assert.equal(result.indi, true);
      assert.ok(!calls.some((c) => c.startsWith('rotatorAction:connect')));
    }
  );
});

// The Alpaca sky simulator as PINS lists it while its server is down - with an INDI driver of
// the same type still set in the profile, as found on the local PINS 2026-12.
const ALPACA_OFFLINE = {
  Id: 'focuser_sky_simulator_unique-id',
  DisplayName: 'Focuser Sky Simulator for ALPACA @ 127.0.0.1 #0 (OFFLINE)',
  Category: 'OFFLINE',
};
const ALPACA_BACK = {
  ...ALPACA_OFFLINE,
  DisplayName: 'Focuser Sky Simulator for ALPACA @ 127.0.0.1 #0',
  Category: 'ASCOM Alpaca',
};

test('connectDevice searches an OFFLINE Alpaca device again instead of restarting INDI', async () => {
  setupStore({ FocuserSettings: { IndiDriver: 'indi_simulator_focus' } });
  await withApi(
    {
      profileChangeValue: () => ({ Success: true }),
      focusAction: () => ({ Success: true, Response: [] }),
    },
    async (calls) => {
      const recovering = [];
      const result = await connectDevice('focusAction', ALPACA_OFFLINE, {
        t,
        refreshDevices: async () => [ALPACA_BACK],
        onRecovering: (kind) => recovering.push(kind),
      });
      assert.equal(result.status, 'connected');
      assert.equal(result.device, ALPACA_BACK);
      assert.deepEqual(recovering, ['rescan', null]);
      assert.ok(!calls.some((c) => c.startsWith('profileChangeValue')), 'no INDI driver restart');
      assert.deepEqual(calls, [
        'focusAction:rescan',
        'focusAction:connect?to=focuser_sky_simulator_unique-id',
      ]);
    }
  );
});

test('connectDevice reports an Alpaca device that stays away as not found', async () => {
  setupStore({ FocuserSettings: { IndiDriver: 'indi_simulator_focus' } });
  await withApi({ focusAction: () => ({ Success: true, Response: [] }) }, async (calls) => {
    const result = await connectDevice('focusAction', ALPACA_OFFLINE, {
      t,
      refreshDevices: async () => [ALPACA_OFFLINE],
    });
    assert.equal(result.status, 'notFound');
    assert.equal(result.indi, false);
    assert.deepEqual(calls, ['focusAction:rescan']);
  });
});

test('connectDevice leaves an OFFLINE guider to its own connect', async () => {
  setupStore();
  await withApi({ guiderAction: () => ({ Success: true }) }, async (calls) => {
    const result = await connectDevice(
      'guiderAction',
      { Id: 'PHD2', DisplayName: 'PHD2 (OFFLINE)', Category: 'OFFLINE' },
      { t, refreshDevices: noRefresh }
    );
    assert.equal(result.status, 'connected');
    assert.deepEqual(calls, ['guiderAction:connect?to=PHD2']);
  });
});

test('cancelDeviceConnect calls the matching cancel endpoint', async () => {
  await withApi({ cameraCancelConnect: () => ({ Success: true }) }, async (calls) => {
    await cancelDeviceConnect('cameraAction');
    assert.deepEqual(calls, ['cameraCancelConnect:']);
  });
  await assert.rejects(cancelDeviceConnect('nopeAction'), /Invalid API method/);
});

test('connectDevice keeps the INDI OnStep focuser off the USB port of the native OnStepX mount', async (ctx) => {
  mockRunningDrivers(ctx, { 'LX200 OnStep': 'indi_lx200_OnStep' });
  const { useDeviceProblemStore } = await import('@/store/deviceProblemStore');
  // As the Pi lists it: DriverInfo does not name the driver
  const onstep = {
    Id: 'LX200 OnStep',
    DisplayName: 'LX200 OnStep (INDI)',
    Category: 'INDI',
    DriverInfo: 'INDI Driver',
  };
  setupStore(ONSTEPX_PROFILE);
  await withApi({ focusAction: () => ({ Success: true }) }, async (calls) => {
    await assert.rejects(connectDevice('focusAction', onstep, { t, refreshDevices: noRefresh }));
    assert.deepEqual(calls, [], 'the backend is never asked');
    const problem = useDeviceProblemStore().problemOf('focusAction');
    assert.equal(problem.kind, 'onstepPort');
    assert.equal(problem.detail, '');

    // An Alpaca focuser has no part in it
    const alpaca = { Id: 'alpaca-1', DisplayName: 'Alpaca Focuser', Category: 'ASCOM Alpaca' };
    const ok = await connectDevice('focusAction', alpaca, { t, refreshDevices: noRefresh });
    assert.equal(ok.status, 'connected');
  });

  setupStore({
    ...ONSTEPX_PROFILE,
    FocuserSettings: { ...ONSTEPX_PROFILE.FocuserSettings, IndiConnectionMode: 'CONNECTION_TCP' },
  });
  await withApi({ focusAction: () => ({ Success: true }) }, async (calls) => {
    const result = await connectDevice('focusAction', onstep, { t, refreshDevices: noRefresh });
    assert.equal(result.status, 'connected', 'over the network it connects');
    assert.deepEqual(calls, ['focusAction:connect?to=LX200%20OnStep']);
  });
});

test('connectProfileDevice blocks the INDI OnStep focuser but not an Alpaca one', async (ctx) => {
  mockRunningDrivers(ctx, { 'LX200 OnStep': 'indi_lx200_OnStep' });
  const { connectProfileDevice } = await import('@/utils/deviceConnection');
  // The focuser list of the Pi
  const list = [
    { Id: 'No_Device', Category: '', DriverInfo: '', DisplayName: 'No focuser' },
    {
      Id: 'LX200 OnStep',
      Category: 'INDI',
      DriverInfo: 'INDI Driver',
      DisplayName: 'LX200 OnStep (INDI)',
    },
    { Id: 'alpaca-1', Category: 'ASCOM Alpaca', DriverInfo: '', DisplayName: 'Alpaca Focuser' },
  ];
  const focusAction = (action) =>
    action === 'list-devices' ? { Success: true, Response: list } : { Success: true };

  setupStore(ONSTEPX_PROFILE);
  await withApi({ focusAction }, async (calls) => {
    await assert.rejects(connectProfileDevice('focusAction'), /network/);
    assert.deepEqual(calls, ['focusAction:list-devices'], 'no connect');
  });

  // The profile still carries the OnStep driver, but an Alpaca focuser is picked
  setupStore({
    ...ONSTEPX_PROFILE,
    FocuserSettings: { ...ONSTEPX_PROFILE.FocuserSettings, Id: 'alpaca-1' },
  });
  await withApi({ focusAction }, async (calls) => {
    const result = await connectProfileDevice('focusAction');
    assert.equal(result.status, 'connected');
    assert.deepEqual(calls, ['focusAction:list-devices', 'focusAction:connect']);
  });
});

test('the running driver decides: a slot set to None still reaches the OnStep device', async (ctx) => {
  const { connectProfileDevice } = await import('@/utils/deviceConnection');
  mockRunningDrivers(ctx, {
    'LX200 OnStep': 'indi_lx200_OnStep',
    'Pegasus UPB': 'indi_pegasus_upb',
  });
  const onstep = {
    Id: 'LX200 OnStep',
    DisplayName: 'LX200 OnStep (INDI)',
    Category: 'INDI',
    DriverInfo: 'INDI Driver',
  };
  // The weather slot of the Pi, switched to serial: no driver of its own, the focuser's
  // OnStep driver brought the device up
  const weather = {
    Id: 'LX200 OnStep',
    IndiDriver: 'None',
    IndiConnectionMode: 'CONNECTION_SERIAL',
  };
  setupStore({ TelescopeSettings: { Id: 'OnStepX' }, WeatherDataSettings: weather });
  const weatherAction = (action) =>
    action === 'list-devices' ? { Success: true, Response: [onstep] } : { Success: true };
  await withApi({ weatherAction }, async (calls) => {
    await assert.rejects(connectDevice('weatherAction', onstep, { t, refreshDevices: noRefresh }));
    await assert.rejects(connectProfileDevice('weatherAction'), /network/);
    assert.ok(!calls.some((call) => call.startsWith('weatherAction:connect')), 'no connect');
  });

  // A serial UPB beside the OnStepX mount has its own port
  const upb = { Id: 'Pegasus UPB', DisplayName: 'Pegasus UPB (INDI)', Category: 'INDI' };
  setupStore({
    TelescopeSettings: { Id: 'OnStepX' },
    FocuserSettings: {
      Id: 'Pegasus UPB',
      IndiDriver: 'indi_pegasus_upb',
      IndiConnectionMode: 'CONNECTION_SERIAL',
    },
  });
  await withApi({ focusAction: () => ({ Success: true }) }, async (calls) => {
    const result = await connectDevice('focusAction', upb, { t, refreshDevices: noRefresh });
    assert.equal(result.status, 'connected');
    assert.deepEqual(calls, ['focusAction:connect?to=Pegasus%20UPB']);
  });
});
