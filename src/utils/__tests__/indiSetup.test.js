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
