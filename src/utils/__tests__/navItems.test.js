import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import {
  CORE_NAV_ITEMS,
  DEFAULT_ORDER,
  FORMER_DEFAULT_ORDER,
  NAV_GROUPS,
  effectiveNavOrder,
  isNavItemActive,
  navSlots,
  pluginNavGroup,
  sortNavItems,
  splitNavItems,
} from '../navItems.js';

const byId = (id) => CORE_NAV_ITEMS.find((item) => item.id === id);
const ids = (items) => items.map(({ id }) => id);

test('every core entry has a group and a place in the default order', () => {
  assert.deepEqual([...DEFAULT_ORDER].sort(), ids(CORE_NAV_ITEMS).sort());
  assert.ok(CORE_NAV_ITEMS.every(({ group }) => NAV_GROUPS.includes(group)));
});

test('a plugin without a valid group goes to the system group', () => {
  assert.equal(pluginNavGroup({ navGroup: 'plan' }), 'plan');
  assert.equal(pluginNavGroup({ navGroup: 'nonsense' }), 'system');
  assert.equal(pluginNavGroup({}), 'system');
});

test('every navGroup in a plugin.json exists', async () => {
  const root = new URL('../../plugins/', import.meta.url);
  const folders = (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory());
  for (const { name } of folders) {
    const plugin = JSON.parse(await readFile(new URL(`${name}/plugin.json`, root), 'utf8'));
    if (plugin.navGroup) assert.ok(NAV_GROUPS.includes(plugin.navGroup), name);
  }
});

test('only an order nobody touched gives way to the new default', () => {
  assert.equal(effectiveNavOrder([...FORMER_DEFAULT_ORDER]), DEFAULT_ORDER);
  assert.equal(effectiveNavOrder(undefined), DEFAULT_ORDER);
  const own = ['guider', 'overview', 'camera'];
  assert.equal(effectiveNavOrder(own), own);
});

test('an own order from before the overview gets it in front', () => {
  const own = ['guider', ...FORMER_DEFAULT_ORDER.filter((id) => id !== 'guider')];
  assert.deepEqual(effectiveNavOrder(own), ['overview', ...own]);
});

test('entries the order does not know go to the end', () => {
  const items = [{ id: 'plugin-x' }, { id: 'camera' }, { id: 'sequence' }];
  assert.deepEqual(ids(sortNavItems(items, ['sequence', 'camera'])), [
    'sequence',
    'camera',
    'plugin-x',
  ]);
});

test('the last slot becomes "More" only when not everything fits', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }));
  const { bar, more } = splitNavItems(items, 5);
  assert.deepEqual(ids(bar), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(more), ['e', 'f']);
  assert.deepEqual(splitNavItems(items, 6), { bar: items, more: [] });
});

test('a phone has five slots both ways, a tablet more', () => {
  assert.equal(navSlots({ width: 320, height: 640 }, false), 5);
  assert.equal(navSlots({ width: 390, height: 844 }, false), 5);
  assert.equal(navSlots({ width: 844, height: 390 }, true), 5);
  assert.ok(navSlots({ width: 1024, height: 768 }, true) > 5);
});

test('the open page is marked, below the atlas only the atlas', () => {
  assert.equal(isNavItemActive(byId('camera'), '/camera', false), true);
  assert.equal(isNavItemActive(byId('camera'), '/camera', true), false);
  assert.equal(isNavItemActive(byId('skyview'), '/camera', true), true);
  assert.equal(isNavItemActive(byId('equipment'), '/', false), true);
  assert.equal(isNavItemActive({ id: 'plugin-a', to: '/plugin1' }, '/plugin10', false), false);
});
