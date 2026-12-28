import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const {
  INDI_SETUP_OPTION,
  groupDeviceOptions,
  indiDriverLabel,
  prepareIndiDriverList,
  searchIndiDrivers,
} = await import('@/utils/indiSetup');

const FOCUSERS = [
  { Name: 'indi_myfocuserpro2_focus', Label: 'MyFocuserPro2' },
  { Name: 'indi_gemini_focus', Label: 'Gemini Focuser' },
  { Name: 'indi_asi_focuser', Label: 'ZWO EAF' },
  { Name: 'indi_moonlite_focus', Label: 'MoonLite' },
];

test('prepareIndiDriverList hides, renames and sorts like the dropdowns', () => {
  const list = prepareIndiDriverList('focuser', FOCUSERS, 'indi_asi_focuser');
  assert.deepEqual(
    list.map(indiDriverLabel),
    ['Gemini / MyFocuserPro2', 'MoonLite', 'ZWO EAF'],
    'indi_gemini_focus is hidden, MyFocuserPro2 shows its Gemini name'
  );
});

test('prepareIndiDriverList adds a configured driver PINS files under another type', () => {
  const list = prepareIndiDriverList('focuser', FOCUSERS, 'indi_pegasus_focuscube');
  assert.ok(list.some((d) => d.Name === 'indi_pegasus_focuscube'));
  assert.equal(prepareIndiDriverList('focuser', undefined, 'None').length, 0);
});

test('searchIndiDrivers matches label and driver name, ignoring case and separators', () => {
  const list = prepareIndiDriverList('focuser', FOCUSERS, '');
  const names = (query) => searchIndiDrivers(list, query).map((d) => d.Name);

  assert.deepEqual(
    names(''),
    list.map((d) => d.Name)
  );
  assert.deepEqual(names('eaf'), ['indi_asi_focuser']);
  assert.deepEqual(names('ASI'), ['indi_asi_focuser']);
  assert.deepEqual(names('moon lite'), ['indi_moonlite_focus']);
  assert.deepEqual(names('gemini'), ['indi_myfocuserpro2_focus']);
  assert.deepEqual(names('my-focuser'), ['indi_myfocuserpro2_focus']);
  assert.deepEqual(names('zwo moon'), []);
});

test('groupDeviceOptions puts INDI and OFFLINE entries apart from the rest', () => {
  const groups = groupDeviceOptions([
    { Id: 'No_Device', DisplayName: 'No Camera', Category: '' },
    { Id: 'ZWO', DisplayName: 'ZWO ASI2600MM', Category: 'ZWO' },
    { Id: 'Sim', DisplayName: 'Sim (INDI)', Category: 'INDI' },
    { Id: 'Old', DisplayName: 'Old (INDI) (OFFLINE)', Category: 'OFFLINE' },
    // PINS marks an Alpaca device whose server is down OFFLINE as well
    {
      Id: 'sim',
      DisplayName: 'Focuser Sky Simulator for ALPACA @ 127.0.0.1 #0 (OFFLINE)',
      Category: 'OFFLINE',
    },
  ]);
  assert.deepEqual(
    groups.devices.map((d) => d.Id),
    ['No_Device', 'ZWO', 'sim']
  );
  assert.deepEqual(
    groups.indi.map((d) => d.Id),
    ['Sim', 'Old']
  );
  assert.deepEqual(groupDeviceOptions(null), { devices: [], indi: [] });
});

test('the INDI setup entry can never collide with a device', () => {
  assert.ok(INDI_SETUP_OPTION.startsWith('__'));
});

test('addSharedIndiDrivers adds drivers PINS files under another type', async () => {
  const { addSharedIndiDrivers, sharedIndiDriverTypes } = await import('@/utils/indiSetup');
  assert.deepEqual(sharedIndiDriverTypes('focuser').sort(), ['switches', 'telescope']);
  assert.deepEqual(sharedIndiDriverTypes('camera'), []);

  const list = addSharedIndiDrivers('focuser', FOCUSERS, {
    switches: [
      { Name: 'indi_pegasus_upb', Label: 'Pegasus UPB' },
      { Name: 'indi_pegasus_uch', Label: 'Pegasus UCH' },
    ],
    telescope: [
      { Name: 'indi_lx200_OnStep', Label: 'LX200 OnStep' },
      { Name: 'indi_eqmod_telescope', Label: 'EQMod Mount' },
    ],
  });
  const names = list.map((d) => d.Name);
  assert.ok(names.includes('indi_pegasus_upb'), 'UPB brings a focuser');
  assert.ok(names.includes('indi_lx200_OnStep'), 'OnStep brings a focuser');
  assert.ok(!names.includes('indi_pegasus_uch'), 'a hub without focuser stays out');
  assert.ok(!names.includes('indi_eqmod_telescope'), 'a mount without focuser stays out');
  assert.equal(list.length, FOCUSERS.length + 2);
});

test('addSharedIndiDrivers adds only listed drivers, once, and tolerates missing lists', async () => {
  const { addSharedIndiDrivers } = await import('@/utils/indiSetup');
  const arco = { Name: 'indi_esattoarco_focus', Label: 'Esatto Arco Focuser' };
  const own = [arco];
  // Not installed: nothing to add
  assert.deepEqual(addSharedIndiDrivers('rotator', own, {}), own);
  // Already in the own list: not doubled
  assert.equal(addSharedIndiDrivers('rotator', own, { focuser: [arco] }).length, 1);
  assert.deepEqual(addSharedIndiDrivers('camera', undefined, undefined), []);
});

test('prepareIndiDriverList sorts a driver without label by its name', () => {
  const list = prepareIndiDriverList(
    'focuser',
    [{ Name: 'indi_pegasus_upb' }, { Name: 'indi_moonlite_focus', Label: 'MoonLite' }],
    ''
  );
  assert.deepEqual(
    list.map((d) => d.Name),
    ['indi_pegasus_upb', 'indi_moonlite_focus']
  );
});

test('addSharedIndiDrivers offers power boxes as weather and dew controllers as switches', async () => {
  const { addSharedIndiDrivers, sharedIndiDriverTypes } = await import('@/utils/indiSetup');
  assert.deepEqual(sharedIndiDriverTypes('weather').sort(), ['flatpanel', 'switches', 'telescope']);
  assert.deepEqual(sharedIndiDriverTypes('switches'), ['weather']);

  const weather = addSharedIndiDrivers('weather', [], {
    switches: [
      { Name: 'indi_pegasus_upb', Label: 'Pegasus UPB' },
      // AUX only, no weather sensors
      { Name: 'indi_usbdewpoint', Label: 'USB Dew Point' },
    ],
    flatpanel: [
      { Name: 'indi_pegasus_flatmaster_neo', Label: 'FlatMaster Neo' },
      { Name: 'indi_flipflat', Label: 'Flip Flat' },
    ],
    telescope: [{ Name: 'indi_lx200_OnStep', Label: 'LX200 OnStep' }],
  });
  assert.deepEqual(
    weather.map((d) => d.Name),
    ['indi_pegasus_upb', 'indi_pegasus_flatmaster_neo', 'indi_lx200_OnStep']
  );

  const switches = addSharedIndiDrivers('switches', [], {
    weather: [
      { Name: 'indi_usbdewpoint', Label: 'USB Dew Point' },
      { Name: 'indi_planewave_deltat', Label: 'PlaneWave DeltaT' },
      { Name: 'indi_openweathermap_weather', Label: 'OpenWeatherMap Weather' },
    ],
    // OnStep's outputs carry no AUX_INTERFACE, so NINA's switch search would not find it
    telescope: [{ Name: 'indi_lx200_OnStep', Label: 'LX200 OnStep' }],
  });
  assert.deepEqual(
    switches.map((d) => d.Name),
    ['indi_usbdewpoint', 'indi_planewave_deltat']
  );
});

const CATALOGUE = [
  { Name: 'indi_a_focus', Label: 'A', Installed: true, Types: ['focuser'], Detected: false },
  { Name: 'indi_z_focus', Label: 'Z', Installed: true, Types: ['focuser'], Detected: true },
  { Name: 'indi_new', Label: '1 New', Installed: true, Types: [], Models: ['Wonder 3000'] },
  { Name: 'indi_gone_focus', Label: 'Gone', Installed: false, Types: ['focuser'] },
  { Name: 'indi_cam', Label: 'Cam', Installed: true, Types: ['camera'], Manufacturer: ['Acme'] },
];

test('prepareIndiDriverList offers a catalogue by type: detected first, unknown type last', () => {
  assert.deepEqual(
    prepareIndiDriverList('focuser', CATALOGUE, '').map((d) => d.Name),
    ['indi_z_focus', 'indi_a_focus', 'indi_new']
  );
});

test('a configured driver stays visible, and only a missing one is called not installed', async () => {
  const { isMissingIndiDriver } = await import('@/utils/indiSetup');
  const current = (name, list = CATALOGUE) =>
    prepareIndiDriverList('focuser', list, name).find((d) => d.Name === name);

  assert.equal(isMissingIndiDriver(current('indi_gone_focus')), true);
  assert.equal(current('indi_gone_focus').Label, 'Gone');
  assert.equal(isMissingIndiDriver(current('indi_never_heard_of')), true);
  assert.equal(isMissingIndiDriver(current('indi_cam')), false, 'serves another type');
  // An older plugin does not tell, so nothing is claimed
  assert.equal(isMissingIndiDriver(current('indi_gone_focus', FOCUSERS)), false);
});

test('searchIndiDrivers finds models and makers of the catalogue', () => {
  const names = (query) => searchIndiDrivers(CATALOGUE, query).map((d) => d.Name);
  assert.deepEqual(names('wonder3000'), ['indi_new']);
  assert.deepEqual(names('acme cam'), ['indi_cam']);
});

test('indiSetupProblem names what keeps INDI from working', async () => {
  const { indiSetupProblem } = await import('@/utils/indiSetup');
  const problem = (ServerState, ServerInstalled = true) =>
    indiSetupProblem({ ServerState, ServerInstalled });
  assert.equal(indiSetupProblem(null), null);
  assert.equal(problem('Running'), null);
  assert.equal(problem('Starting'), null);
  assert.equal(problem('NotInstalled', false), 'notInstalled');
  assert.equal(problem('NotInstalled'), 'failed');
  assert.equal(problem('PortInUse'), 'foreignServer');
  assert.equal(problem('Failed'), 'failed');
});
