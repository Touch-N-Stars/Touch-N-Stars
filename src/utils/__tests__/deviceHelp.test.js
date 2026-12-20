import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { deviceHelp, deviceKind, hasDriverFinder } = await import('@/utils/deviceHelp');
const { DEVICE_MAP } = await import('@/utils/equipmentDevices');
const { DEVICE_SLOTS } = await import('@/utils/deviceSlots');

const INDI_MOUNT = { id: 'EQMod Mount', name: 'EQMod Mount (INDI)', category: 'INDI' };
const help = ({ problem = {}, context = {} } = {}) =>
  deviceHelp({
    apiAction: 'mountAction',
    problem: {
      kind: 'failed',
      workedBefore: false,
      detail: '',
      device: INDI_MOUNT,
      serial: null,
      ...problem,
    },
    settings: { Id: 'EQMod Mount', IndiDriver: 'indi_eqmod_telescope' },
    isPINS: true,
    serialPossible: true,
    finder: true,
    configurable: true,
    capturing: false,
    ...context,
  });

test('the first failed connect of an INDI mount offers retry, USB check and driver finder', () => {
  const { main, more, step } = help();
  assert.deepEqual(main, ['retry', 'ports', 'driver']);
  assert.deepEqual(more, ['settings']);
  assert.equal(step, 'firstPort');
});

test('a device that worked before is checked for power and cable first, the driver comes last', () => {
  for (const kind of ['failed', 'lost', 'notFound']) {
    const { main, more } = help({ problem: { kind, workedBefore: true } });
    assert.deepEqual(main, ['retry', 'ports'], kind);
    assert.deepEqual(more, ['driver', 'settings'], kind);
  }
  assert.equal(help({ problem: { workedBefore: true } }).step, 'workedBefore');
  assert.equal(help({ problem: { kind: 'lost', workedBefore: true } }).step, 'lost');
});

test('a camera has no USB port to check', () => {
  const { main, step } = help({
    problem: { device: { id: 'ZWO', name: 'ZWO (INDI)', category: 'INDI' } },
    context: { apiAction: 'cameraAction', serialPossible: false },
  });
  assert.deepEqual(main, ['retry', 'driver']);
  assert.equal(step, 'firstDriver');
});

test('a driver without a serial port gets no USB check', () => {
  assert.ok(!help({ problem: { serial: false } }).main.includes('ports'));
  assert.ok(help({ problem: { serial: true } }).main.includes('ports'));
});

test('an Alpaca device is looked for in the network, also with an old INDI driver set', () => {
  const device = { id: 'alpaca-1', name: 'Mount', category: 'ASCOM Alpaca' };
  const first = help({ problem: { device } });
  assert.deepEqual(first.main, ['retry']);
  assert.deepEqual(first.more, ['settings']);
  assert.equal(first.step, 'network');
  assert.equal(help({ problem: { device, kind: 'lost', workedBefore: true } }).step, 'lostNetwork');
  assert.equal(help({ problem: { device, workedBefore: true } }).step, 'workedBeforeNetwork');
});

test('a simulator needs neither cable nor driver', () => {
  const byName = help({
    problem: { device: { id: 'sim', name: 'Telescope Simulator (INDI)', category: 'INDI' } },
  });
  assert.deepEqual(byName.main, ['retry']);
  assert.deepEqual(byName.more, ['settings']);
  const byDriver = help({ context: { settings: { IndiDriver: 'indi_simulator_telescope' } } });
  assert.equal(byDriver.kind, 'simulator');
});

test('official N.I.N.A. only offers to connect again', () => {
  const { main, more, step } = help({
    problem: { device: { id: 'ASCOM.EQMOD', name: 'EQMOD', category: 'ASCOM' } },
    context: { isPINS: false, serialPossible: false, configurable: false },
  });
  assert.deepEqual(main, ['retry']);
  assert.deepEqual(more, []);
  assert.equal(step, 'windows');
});

test('a native PINS driver is no reason to suggest another one first', () => {
  const native = help({ problem: { device: { id: 'a', name: 'ZWO EAF', category: 'ZWOptical' } } });
  assert.deepEqual(native.main, ['retry']);
  assert.deepEqual(native.more, ['driver', 'settings']);
  const onStepX = help({
    problem: { device: { id: 'OnStepX', name: 'OnStepX', category: 'OnStep' } },
    context: { settings: { Id: 'OnStepX' } },
  });
  assert.deepEqual(onStepX.main, ['retry', 'ports']);
});

test('guiders are software: no port, no driver', () => {
  const context = { apiAction: 'guiderAction', serialPossible: false, finder: false };
  const guider = (id) => help({ problem: { device: { id, name: '', category: '' } }, context });
  assert.equal(guider('InternalGuider').step, 'nativeGuider');
  assert.equal(guider('PHD2_Single').step, 'guiderSoftware');
  assert.deepEqual(guider('PHD2_Single').main, ['retry']);
});

test('while pictures are taken no driver change is offered', () => {
  const { main, more, driverPaused } = help({ context: { capturing: true } });
  assert.ok(!main.includes('driver') && !more.includes('driver'));
  assert.equal(driverPaused, true);
});

test('without an answer nothing is suggested to change', () => {
  const { main, more, step } = help({ problem: { kind: 'noAnswer' } });
  assert.deepEqual(main, ['retry']);
  assert.deepEqual(more, ['settings']);
  assert.equal(step, 'noAnswer');
});

test('an OFFLINE placeholder keeps the kind its name tells', () => {
  const kindOf = (name) =>
    deviceKind({
      apiAction: 'focusAction',
      device: { id: 'x', name, category: 'OFFLINE' },
      settings: {},
      isPINS: true,
    });
  assert.equal(kindOf('Focuser (INDI) (OFFLINE)'), 'indi');
  assert.equal(kindOf('Focuser (OFFLINE)'), 'unknown');
});

test('driver finders exist for mount, cameras, focuser and filter wheel only', () => {
  const withFinder = Object.entries(DEVICE_MAP)
    .filter(([apiAction, { indiType }]) => hasDriverFinder(apiAction, indiType))
    .map(([apiAction]) => apiAction);
  assert.deepEqual(withFinder.sort(), [
    'cameraAction',
    'filterAction',
    'focusAction',
    'guideCameraAction',
    'mountAction',
  ]);
});

test('every device of DEVICE_MAP has its slot entry', () => {
  assert.deepEqual(
    DEVICE_SLOTS.map((slot) => slot.apiAction).sort(),
    Object.keys(DEVICE_MAP).sort()
  );
});

test('a USB port held by the OnStepX mount only offers the device settings', () => {
  const result = help({ problem: { kind: 'onstepPort' } });
  assert.equal(result.step, 'onstepPort');
  assert.deepEqual(result.main, ['settings']);
  assert.deepEqual(result.more, []);
  assert.deepEqual(
    help({ problem: { kind: 'onstepPort' }, context: { configurable: false } }).main,
    []
  );
});
