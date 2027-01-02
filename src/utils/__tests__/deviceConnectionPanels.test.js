import test from 'node:test';
import assert from 'node:assert/strict';
import { connectionPanels } from '../deviceConnectionPanels.js';

const indi = (name) => ({ Id: name, DisplayName: `${name} (INDI)`, Category: 'INDI' });
const alpaca = { Id: 'guid', DisplayName: 'Alpaca Device', Category: 'ASCOM Alpaca' };
const native = { Id: 'native', DisplayName: 'Native Device', Category: 'ZWO' };

test('nothing picked has no settings', () => {
  assert.deepEqual(connectionPanels('mountAction', null), []);
  assert.deepEqual(connectionPanels('mountAction', { Id: 'No_Device' }), []);
  assert.deepEqual(connectionPanels('guiderAction', { Id: 'No_Guider' }), []);
});

test('INDI and Alpaca devices show how they are connected', () => {
  assert.deepEqual(connectionPanels('mountAction', indi('EQMod Mount')), ['serial']);
  assert.deepEqual(connectionPanels('mountAction', alpaca), ['alpaca']);
  assert.deepEqual(connectionPanels('mountAction', native), []);
});

test('a camera has settings over Alpaca only', () => {
  assert.deepEqual(connectionPanels('cameraAction', alpaca), ['alpaca']);
  assert.deepEqual(connectionPanels('cameraAction', indi('CCD')), []);
});

test('devices with settings of their own', () => {
  assert.deepEqual(connectionPanels('mountAction', { Id: 'OnStepX', DisplayName: 'OnStepX' }), [
    'onstepx',
  ]);
  assert.deepEqual(connectionPanels('guiderAction', { Id: 'PHD2_Single' }), ['guider']);
  assert.deepEqual(connectionPanels('weatherAction', { Id: 'x', DisplayName: 'OpenWeatherMap' }), [
    'weatherKey',
  ]);
  assert.deepEqual(connectionPanels('switchAction', indi('SVBONY PowerBox')), [
    'serial',
    'powerbox',
  ]);
});

test('the slot count is for wheels that have slots and do not report them', () => {
  assert.deepEqual(connectionPanels('filterAction', native), ['slots']);
  assert.deepEqual(connectionPanels('filterAction', indi('EFW')), ['serial']);
  assert.deepEqual(connectionPanels('filterAction', { Id: 'Manual Filter Wheel' }), []);
});
