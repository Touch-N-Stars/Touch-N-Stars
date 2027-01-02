import test from 'node:test';
import assert from 'node:assert/strict';
import { NAV_AREAS, areaOfPath, rigEntries } from '../navAreas.js';
import { CORE_NAV_ITEMS } from '../navItems.js';
import { DEVICES } from '../deviceSheets.js';

test('every page belongs to an area', () => {
  assert.equal(areaOfPath('/overview'), 'overview');
  assert.equal(areaOfPath('/sequence'), 'sequence');
  for (const path of ['/rig', '/mount', '/settings', '/', '/telescopius']) {
    assert.equal(areaOfPath(path), 'rig', path);
  }
});

test('every navigation entry is an area, a device or on the rig page', () => {
  const plugin = { id: 'plugin-x', group: 'plan', to: '/x' };
  const { tools, system } = rigEntries([...CORE_NAV_ITEMS, plugin]);
  const reachable = [
    'equipment',
    ...[...NAV_AREAS, ...DEVICES, ...tools, ...system].map(({ id }) => id),
  ];
  for (const { id } of [...CORE_NAV_ITEMS, plugin]) assert.ok(reachable.includes(id), id);
  assert.equal(new Set(reachable).size, reachable.length);
});
