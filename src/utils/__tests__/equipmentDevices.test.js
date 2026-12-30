import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

// Import AFTER the globals exist: the store's transitive imports touch browser APIs
// at module load.
const { apiStore } = await import('@/store/store');
const apiService = (await import('@/services/apiService')).default;
const {
  DEVICE_MAP,
  apiActionForApiName,
  applyIndiDriver,
  assignSerialPort,
  evaluateIndiScan,
  excludedDeviceIds,
  getIndiDriver,
  isIndiDevice,
  otherCameraSlot,
  isHiddenIndiDriver,
  isOfflineDevice,
  phd2ConnectBlockers,
  redirectManualFilterWheel,
  reloadIndiDriver,
  resolveReloadedDevice,
  isUnlistedIndiDriver,
  setProfileDevice,
  MANUAL_FILTER_WHEEL_ID,
} = await import('@/utils/equipmentDevices');

// Records every API call the reload makes, in order, and keeps the real methods out of
// the network.
function stubApi(calls) {
  const original = {
    profileChangeValue: apiService.profileChangeValue,
    rotatorAction: apiService.rotatorAction,
  };
  apiService.profileChangeValue = async (path, value) => {
    calls.push(`profileChangeValue:${path}=${value}`);
  };
  apiService.rotatorAction = async (action) => {
    calls.push(`rotatorAction:${action}`);
    return { Response: [], Success: true };
  };
  return () => Object.assign(apiService, original);
}

function setup(indiDriver, calls) {
  freshPinia();
  const store = apiStore();
  store.profileInfo = { RotatorSettings: { IndiDriver: indiDriver } };
  store.fetchProfilInfos = async () => {
    calls.push('fetchProfilInfos');
  };
  return store;
}

test('reloadIndiDriver unloads and reloads the configured driver', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('indi_asi_rotator', calls);

  try {
    assert.equal(await reloadIndiDriver('rotatorAction'), true);
  } finally {
    restore();
  }

  assert.deepEqual(calls, [
    'profileChangeValue:RotatorSettings-IndiDriver=None',
    'rotatorAction:list-devices',
    'profileChangeValue:RotatorSettings-IndiDriver=indi_asi_rotator',
    'rotatorAction:list-devices',
    'fetchProfilInfos',
  ]);
});

test('reloadIndiDriver does nothing when no INDI driver is configured', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('None', calls);

  try {
    assert.equal(await reloadIndiDriver('rotatorAction'), false);
    setup(undefined, calls);
    assert.equal(await reloadIndiDriver('rotatorAction'), false);
  } finally {
    restore();
  }

  assert.deepEqual(calls, []);
});

test('reloadIndiDriver ignores devices without an INDI driver setting', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('indi_asi_rotator', calls);

  try {
    // PHD2 has no IndiDriver, so guiderAction is not part of the map.
    assert.equal(await reloadIndiDriver('guiderAction'), false);
  } finally {
    restore();
  }

  assert.deepEqual(calls, []);
});

test('getIndiDriver reads the driver from the matching profile section', () => {
  const calls = [];
  setup('indi_asi_rotator', calls);
  assert.equal(getIndiDriver('rotatorAction'), 'indi_asi_rotator');
  assert.equal(getIndiDriver('cameraAction'), null);
  assert.equal(getIndiDriver('guiderAction'), null);
});

test('isOfflineDevice detects the category and the label fallback', () => {
  assert.equal(isOfflineDevice({ Category: 'OFFLINE' }), true);
  assert.equal(
    isOfflineDevice({ Category: '', DisplayName: 'ZWO CAA CAA (INDI) (OFFLINE)' }),
    true
  );
  assert.equal(isOfflineDevice({ Category: 'INDI', DisplayName: 'ZWO CAA CAA (INDI)' }), false);
  assert.equal(isOfflineDevice(null), false);
  assert.equal(isOfflineDevice(undefined), false);
  assert.equal(isOfflineDevice({}), false);
});

test('apiActionForApiName bridges the focuser/focus naming mismatch', () => {
  // existingEquipmentList says 'focuser', the rescan key is 'focus'.
  assert.equal(apiActionForApiName('focuser'), 'focusAction');
  assert.equal(apiActionForApiName('rotator'), 'rotatorAction');
  assert.equal(apiActionForApiName('guider'), 'guiderAction');
  assert.equal(apiActionForApiName('nonsense'), null);
});

test('setProfileDevice writes the device id into the profile', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('indi_asi_rotator', calls);

  try {
    assert.equal(await setProfileDevice('rotatorAction', 'No_Device'), true);
  } finally {
    restore();
  }

  assert.deepEqual(calls, ['profileChangeValue:RotatorSettings-Id=No_Device', 'fetchProfilInfos']);
});

test('setProfileDevice uses GuiderName instead of Id for the guider', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('None', calls);

  try {
    assert.equal(await setProfileDevice('guiderAction', 'No_Guider'), true);
  } finally {
    restore();
  }

  // The guider is the only device whose selection is not stored under `Id`.
  assert.deepEqual(calls, [
    'profileChangeValue:GuiderSettings-GuiderName=No_Guider',
    'fetchProfilInfos',
  ]);
});

test('setProfileDevice ignores an unknown apiAction', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('None', calls);

  try {
    assert.equal(await setProfileDevice('nonsenseAction', 'No_Device'), false);
  } finally {
    restore();
  }

  assert.deepEqual(calls, []);
});

// --- resolveReloadedDevice --------------------------------------------------
// The OFFLINE entry is a placeholder PINS builds from the profile; the restarted driver
// derives the Id from the INDI device name and need not reproduce it.

const OFFLINE_ENTRY = {
  Id: 'ZWO CAA CAA',
  DisplayName: 'ZWO CAA CAA (INDI) (OFFLINE)',
  Category: 'OFFLINE',
};
const ONLINE_ENTRY = {
  Id: 'ZWO CAA CAA',
  DisplayName: 'ZWO CAA CAA (INDI)',
  Category: 'INDI',
};

test('resolveReloadedDevice matches on the id first', () => {
  const other = { Id: 'other', DisplayName: 'ZWO CAA CAA (INDI)', Category: 'INDI' };
  assert.equal(resolveReloadedDevice(OFFLINE_ENTRY, [other, ONLINE_ENTRY]), ONLINE_ENTRY);
});

test('resolveReloadedDevice falls back to the name without the OFFLINE suffix', () => {
  // The reloaded driver handed out a different id than the profile had stored.
  const stale = { ...OFFLINE_ENTRY, Id: 'stale-profile-id' };
  assert.equal(resolveReloadedDevice(stale, [ONLINE_ENTRY]), ONLINE_ENTRY);
});

test('resolveReloadedDevice treats a still-offline match as unresolved', () => {
  // Reload changed nothing: the hardware really is missing.
  assert.equal(resolveReloadedDevice(OFFLINE_ENTRY, [OFFLINE_ENTRY]), null);

  const stale = { ...OFFLINE_ENTRY, Id: 'stale-profile-id' };
  assert.equal(resolveReloadedDevice(stale, [OFFLINE_ENTRY]), null);
});

test('resolveReloadedDevice never guesses another device', () => {
  const unrelated = { Id: 'other', DisplayName: 'Manual rotator', Category: 'N.I.N.A.' };
  assert.equal(resolveReloadedDevice(OFFLINE_ENTRY, [unrelated]), null);
});

test('resolveReloadedDevice tolerates empty and missing input', () => {
  assert.equal(resolveReloadedDevice(OFFLINE_ENTRY, []), null);
  assert.equal(resolveReloadedDevice(null, [ONLINE_ENTRY]), null);
  assert.equal(resolveReloadedDevice(OFFLINE_ENTRY, null), null);
  assert.equal(resolveReloadedDevice({ Id: 'x' }, [ONLINE_ENTRY]), null);
});

test('isHiddenIndiDriver hides drivers only for their own device type', () => {
  assert.equal(isHiddenIndiDriver('filterwheel', 'indi_manual_wheel'), true);
  assert.equal(isHiddenIndiDriver('focuser', 'indi_gemini_focus'), true);
  assert.equal(isHiddenIndiDriver('focuser', 'indi_manual_wheel'), false);
  assert.equal(isHiddenIndiDriver('filterwheel', 'indi_simulator_wheel'), false);
  assert.equal(isHiddenIndiDriver('camera', 'indi_gemini_focus'), false);
});

// Records the calls redirectManualFilterWheel makes and seeds the filter wheel profile.
function stubFilterApi(calls, indiDriver) {
  const original = {
    profileChangeValue: apiService.profileChangeValue,
    filterAction: apiService.filterAction,
  };
  apiService.profileChangeValue = async (path, value) => {
    calls.push(`profileChangeValue:${path}=${value}`);
  };
  apiService.filterAction = async (action) => {
    calls.push(`filterAction:${action}`);
    return { Response: [], Success: true };
  };

  freshPinia();
  const store = apiStore();
  store.profileInfo = { FilterWheelSettings: { IndiDriver: indiDriver } };
  store.fetchProfilInfos = async () => {
    calls.push('fetchProfilInfos');
  };
  return () => Object.assign(apiService, original);
}

const REDIRECT_CALLS = [
  'profileChangeValue:FilterWheelSettings-IndiDriver=None',
  'filterAction:list-devices',
  `profileChangeValue:FilterWheelSettings-Id=${MANUAL_FILTER_WHEEL_ID}`,
  'fetchProfilInfos',
];

test('redirectManualFilterWheel swaps the configured INDI manual wheel for the NINA one', async () => {
  const calls = [];
  const restore = stubFilterApi(calls, 'indi_manual_wheel');

  try {
    assert.equal(await redirectManualFilterWheel(), MANUAL_FILTER_WHEEL_ID);
  } finally {
    restore();
  }

  assert.deepEqual(calls, REDIRECT_CALLS);
});

test('redirectManualFilterWheel also triggers on the selected device when the profile is clear', async () => {
  const calls = [];
  const restore = stubFilterApi(calls, 'None');

  try {
    const device = { Id: 'Manual Filter', DriverInfo: 'indi_manual_wheel', Category: 'INDI' };
    assert.equal(await redirectManualFilterWheel(device), MANUAL_FILTER_WHEEL_ID);
  } finally {
    restore();
  }

  assert.deepEqual(calls, REDIRECT_CALLS);
});

test('redirectManualFilterWheel leaves other wheels alone', async () => {
  const calls = [];
  const restore = stubFilterApi(calls, 'indi_simulator_wheel');

  try {
    assert.equal(await redirectManualFilterWheel(), null);
    assert.equal(await redirectManualFilterWheel({ Id: 'Manual Filter Wheel' }), null);
    assert.equal(await redirectManualFilterWheel({ DriverInfo: 'n.A.' }), null);
  } finally {
    restore();
  }

  assert.deepEqual(calls, []);
});

test('the guide camera slot maps like the camera, under its own profile section', () => {
  assert.equal(apiActionForApiName('guidecamera'), 'guideCameraAction');
  assert.deepEqual(DEVICE_MAP.guideCameraAction, {
    section: 'GuideCameraSettings',
    rescanKey: 'guideCamera',
    idKey: 'Id',
    indi: true,
    indiType: 'camera',
  });
});

test('PHD2 in PINS waits for the mount and a validated guide camera, nothing else does', () => {
  const pins = { selectedGuider: 'PHD2', isPINS: true };
  assert.deepEqual(phd2ConnectBlockers({ ...pins, mountConnected: true, guidecamOk: true }), []);
  assert.deepEqual(phd2ConnectBlockers({ ...pins, mountConnected: false, guidecamOk: false }), [
    'components.connectEquipment.guider.mountRequired',
    'components.connectEquipment.guider.guideCamRequired',
  ]);
  assert.deepEqual(
    phd2ConnectBlockers({ ...pins, isPINS: false, mountConnected: false, guidecamOk: false }),
    [],
    'NINA connects PHD2 itself'
  );
  assert.deepEqual(
    phd2ConnectBlockers({
      selectedGuider: 'Internal Guider',
      isPINS: true,
      mountConnected: false,
      guidecamOk: false,
    }),
    []
  );
});

// applyIndiDriver: the rescan answer as PINS gave it on the Pi after switching the driver -
// the old profile device turns OFFLINE, the new driver's device shows up as INDI.
function stubMountApi(calls, rescanDevices) {
  const original = {
    profileChangeValue: apiService.profileChangeValue,
    mountAction: apiService.mountAction,
  };
  apiService.profileChangeValue = async (path, value) => {
    calls.push(`profileChangeValue:${path}=${value}`);
    return { Success: true };
  };
  apiService.mountAction = async (action) => {
    calls.push(`mountAction:${action}`);
    return { Response: rescanDevices, Success: true };
  };
  return () => Object.assign(apiService, original);
}

async function runApply(rescanDevices) {
  const calls = [];
  const restore = stubMountApi(calls, rescanDevices);
  freshPinia();
  const store = apiStore();
  store.fetchProfilInfos = async () => {
    calls.push('fetchProfilInfos');
  };
  const { useEquipmentStore } = await import('@/store/equipmentStore');
  const equipmentStore = useEquipmentStore();
  try {
    const result = await applyIndiDriver('mountAction', 'indi_synscan_telescope');
    return { result, calls, rescanned: equipmentStore.rescanTrigger.mount };
  } finally {
    restore();
  }
}

test('applyIndiDriver starts the driver with rescan and selects its device', async () => {
  const { result, calls, rescanned } = await runApply([
    {
      Id: 'Telescope Simulator',
      DisplayName: 'Telescope Simulator (INDI) (OFFLINE)',
      Category: 'OFFLINE',
    },
    { Id: 'No_Device', DisplayName: 'No Mount', Category: '' },
    { Id: 'SynScan', DisplayName: 'SynScan (INDI)', Category: 'INDI' },
    { Id: 'OnStepX', DisplayName: 'OnStepX (serial)', Category: 'OnStepX' },
  ]);

  assert.equal(result.deviceId, 'SynScan');
  assert.equal(result.deviceCount, 1);
  assert.equal(result.scan.status, 'one');
  assert.deepEqual(calls, [
    'profileChangeValue:TelescopeSettings-IndiDriver=indi_synscan_telescope',
    'mountAction:rescan',
    'profileChangeValue:TelescopeSettings-Id=SynScan',
    'fetchProfilInfos',
  ]);
  assert.ok(rescanned > 0, 'open device lists are told to rescan');
});

test('applyIndiDriver leaves the device choice to the user when it is ambiguous', async () => {
  const { result, calls } = await runApply([
    { Id: 'A', DisplayName: 'A (INDI)', Category: 'INDI' },
    { Id: 'B', DisplayName: 'B (INDI)', Category: 'INDI' },
  ]);
  assert.equal(result.deviceId, null);
  assert.equal(result.deviceCount, 2);
  assert.equal(result.scan.status, 'several');
  assert.ok(!calls.some((c) => c.startsWith('profileChangeValue:TelescopeSettings-Id')));
  assert.equal(calls.at(-1), 'fetchProfilInfos');
});

test('applyIndiDriver stops when the profile rejects the driver', async () => {
  const original = apiService.profileChangeValue;
  apiService.profileChangeValue = async () => ({ Success: false, Error: 'nope' });
  freshPinia();
  try {
    await assert.rejects(applyIndiDriver('mountAction', 'indi_x'), /nope/);
  } finally {
    apiService.profileChangeValue = original;
  }
  await assert.rejects(applyIndiDriver('guiderAction', 'indi_x'), /No INDI device type/);
});

test('isUnlistedIndiDriver finds a configured driver its own list does not have', () => {
  const list = [{ Name: 'indi_ieaf_focus' }];
  assert.equal(isUnlistedIndiDriver('focuser', 'indi_asi_focuser', list), true);
  assert.equal(isUnlistedIndiDriver('focuser', 'indi_ieaf_focus', list), false);
  assert.equal(isUnlistedIndiDriver('focuser', 'None', list), false);
  assert.equal(isUnlistedIndiDriver('focuser', undefined, list), false);
  // Hidden on purpose, so not brought back either
  assert.equal(isUnlistedIndiDriver('filterwheel', 'indi_manual_wheel', []), false);
});

// evaluateIndiScan / excludedDeviceIds: what the INDI setup dialog shows after a rescan.
test('evaluateIndiScan tells one, several, offline and nothing apart', () => {
  const live = (id) => ({ Id: id, DisplayName: `${id} (INDI)`, Category: 'INDI' });
  const offline = { Id: 'Old', DisplayName: 'Old (INDI) (OFFLINE)', Category: 'OFFLINE' };
  const native = { Id: 'No_Device', DisplayName: 'No Camera', Category: '' };

  assert.equal(evaluateIndiScan([native, live('A')]).status, 'one');
  assert.deepEqual(
    evaluateIndiScan([live('A'), live('B')]).candidates.map((d) => d.Id),
    ['A', 'B']
  );
  assert.equal(evaluateIndiScan([live('A'), live('B')]).status, 'several');
  assert.equal(evaluateIndiScan([native, offline]).status, 'offline');
  const alpacaOffline = {
    Id: 'sim',
    DisplayName: 'Sim @ 127.0.0.1 #0 (OFFLINE)',
    Category: 'OFFLINE',
  };
  assert.equal(evaluateIndiScan([native, alpacaOffline]).status, 'none');
  assert.equal(evaluateIndiScan([native]).status, 'none');
  assert.equal(evaluateIndiScan(undefined).status, 'none');
});

test('evaluateIndiScan never offers the device of the other camera slot', () => {
  const a = { Id: 'ZWO ASI2600MM', DisplayName: 'ZWO ASI2600MM (INDI)', Category: 'INDI' };
  const b = { Id: 'ZWO ASI120MM', DisplayName: 'ZWO ASI120MM (INDI)', Category: 'INDI' };

  const two = evaluateIndiScan([a, b], { excludeIds: ['ZWO ASI2600MM'] });
  assert.equal(two.status, 'one');
  assert.equal(two.candidates[0].Id, 'ZWO ASI120MM');

  const taken = evaluateIndiScan([a], { excludeIds: ['ZWO ASI2600MM'] });
  assert.equal(taken.status, 'taken');
  assert.deepEqual(taken.candidates, []);
  assert.equal(taken.taken[0].Id, 'ZWO ASI2600MM');
});

test('excludedDeviceIds pairs the two camera slots and nothing else', () => {
  freshPinia();
  const store = apiStore();
  store.profileInfo = {
    CameraSettings: { Id: 'Main' },
    GuideCameraSettings: { Id: 'Guide' },
  };
  assert.deepEqual(excludedDeviceIds('guideCameraAction'), ['Main']);
  assert.deepEqual(excludedDeviceIds('cameraAction'), ['Guide']);
  assert.deepEqual(excludedDeviceIds('mountAction'), []);
  assert.equal(otherCameraSlot('focusAction'), null);
});

test('applyIndiDriver does not give the guide camera the main camera', async () => {
  const calls = [];
  const original = {
    profileChangeValue: apiService.profileChangeValue,
    guideCameraAction: apiService.guideCameraAction,
  };
  apiService.profileChangeValue = async (path, value) => {
    calls.push(`profileChangeValue:${path}=${value}`);
    return { Success: true };
  };
  apiService.guideCameraAction = async () => ({
    Response: [{ Id: 'Main', DisplayName: 'Main (INDI)', Category: 'INDI' }],
    Success: true,
  });
  freshPinia();
  const store = apiStore();
  store.profileInfo = { CameraSettings: { Id: 'Main' } };
  store.fetchProfilInfos = async () => {};
  try {
    const result = await applyIndiDriver('guideCameraAction', 'indi_asi_ccd');
    assert.equal(result.deviceId, null);
    assert.equal(result.scan.status, 'taken');
    assert.ok(!calls.some((c) => c.startsWith('profileChangeValue:GuideCameraSettings-Id')));
  } finally {
    Object.assign(apiService, original);
  }
});

test('every INDI-capable device names its INDI device type', () => {
  for (const [apiAction, mapping] of Object.entries(DEVICE_MAP)) {
    assert.equal(Boolean(mapping.indiType), mapping.indi, apiAction);
  }
});

test('removing the INDI driver moves a selection of its device to No device', async () => {
  const run = async (profileId, devices) => {
    const calls = [];
    const restore = stubMountApi(calls, devices);
    freshPinia();
    const store = apiStore();
    store.profileInfo = { TelescopeSettings: { Id: profileId } };
    store.fetchProfilInfos = async () => {};
    try {
      await applyIndiDriver('mountAction', 'None');
      return calls.filter((c) => c.startsWith('profileChangeValue:TelescopeSettings-Id'));
    } finally {
      restore();
    }
  };
  const noDevice = { Id: 'No_Device', DisplayName: 'No Mount', Category: '' };

  assert.deepEqual(
    await run('EQMod', [
      noDevice,
      { Id: 'EQMod', DisplayName: 'EQMod Mount (INDI) (OFFLINE)', Category: 'OFFLINE' },
    ]),
    ['profileChangeValue:TelescopeSettings-Id=No_Device']
  );
  // An Alpaca mount stays selected, even while its server is down
  assert.deepEqual(
    await run('sim', [
      noDevice,
      {
        Id: 'sim',
        DisplayName: 'Mount Sky Simulator @ 127.0.0.1 #0 (OFFLINE)',
        Category: 'OFFLINE',
      },
    ]),
    []
  );
});

test('isIndiDevice tells INDI placeholders from other OFFLINE devices', () => {
  assert.equal(isIndiDevice({ Category: 'INDI', DisplayName: 'X (INDI)' }), true);
  assert.equal(isIndiDevice({ Category: 'OFFLINE', DisplayName: 'X (INDI) (OFFLINE)' }), true);
  assert.equal(
    isIndiDevice({ Category: 'OFFLINE', DisplayName: 'Y @ 1.2.3.4 #0 (OFFLINE)' }),
    false
  );
  assert.equal(isIndiDevice({ Category: 'ZWO', DisplayName: 'ZWO ASI' }), false);
  assert.equal(isIndiDevice(null), false);
});

test('assignSerialPort fixes the port and turns auto search off', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('indi_eqmod_telescope', calls);
  const original = apiService.profileChangeValue;
  apiService.profileChangeValue = async (path, value) => {
    calls.push(`profileChangeValue:${path}=${value}`);
    return { Success: true };
  };

  let ok;
  try {
    ok = await assignSerialPort('mountAction', '/dev/serial/by-id/usb-FTDI');
  } finally {
    apiService.profileChangeValue = original;
    restore();
  }

  assert.equal(ok, true);
  assert.deepEqual(calls, [
    'profileChangeValue:TelescopeSettings-IndiConnectionMode=CONNECTION_SERIAL',
    'profileChangeValue:TelescopeSettings-IndiPort=/dev/serial/by-id/usb-FTDI',
    'profileChangeValue:TelescopeSettings-IndiAutoSearch=false',
    'fetchProfilInfos',
  ]);
});

test("assignSerialPort sets pins' own OnStepX port, not the INDI fields", async () => {
  const calls = [];
  const restore = stubApi(calls);
  const store = setup('indi_lx200_OnStep', calls);
  store.profileInfo = {
    TelescopeSettings: { Id: 'OnStepX', IndiDriver: 'indi_lx200_OnStep', SerialPort: '' },
  };
  const original = apiService.profileChangeValue;
  apiService.profileChangeValue = async (path, value) => {
    calls.push(`profileChangeValue:${path}=${value}`);
    return { Success: true };
  };

  let ok;
  try {
    ok = await assignSerialPort('mountAction', '/dev/serial/by-path/platform-usb-0:1.4.2');
  } finally {
    apiService.profileChangeValue = original;
    restore();
  }

  assert.equal(ok, true);
  assert.deepEqual(calls, [
    'profileChangeValue:TelescopeSettings-SerialPort=/dev/serial/by-path/platform-usb-0:1.4.2',
    'fetchProfilInfos',
  ]);
});

test('assignSerialPort reports a value NINA rejected', async () => {
  const calls = [];
  const restore = stubApi(calls);
  setup('indi_eqmod_telescope', calls);
  const original = apiService.profileChangeValue;
  apiService.profileChangeValue = async (path) =>
    path.endsWith('IndiPort') ? { Success: false, Error: 'nope' } : { Success: true };

  try {
    assert.equal(await assignSerialPort('mountAction', '/dev/ttyUSB0'), false);
    // No INDI support or no port: nothing is written.
    assert.equal(await assignSerialPort('guiderAction', '/dev/ttyUSB0'), false);
    assert.equal(await assignSerialPort('mountAction', ''), false);
  } finally {
    apiService.profileChangeValue = original;
    restore();
  }
});
