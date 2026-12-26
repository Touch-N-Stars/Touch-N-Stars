import { test } from 'node:test';
import assert from 'node:assert/strict';
import en from '../../locales/en.json' with { type: 'json' };
import { SETTINGS_AREAS, findArea, listedAreas, searchAreas } from '../settingsAreas.js';

const lookup = (key) => key.split('.').reduce((node, part) => node?.[part], en);
const t = (key) => lookup(key) ?? key;
const ids = (areas) => areas.map(({ id }) => id);

test('every title and search text of the areas exists', () => {
  const keys = SETTINGS_AREAS.flatMap((area) => [
    area.title,
    ...(area.simpleTitle ? [area.simpleTitle] : []),
    ...area.search,
  ]);
  assert.deepEqual(
    keys.filter((key) => typeof lookup(key) !== 'string'),
    []
  );
});

test('the ids are unique: they are the links to the areas', () => {
  assert.equal(new Set(ids(SETTINGS_AREAS)).size, SETTINGS_AREAS.length);
  assert.equal(findArea('plateSolver').block, 'rig');
  assert.equal(findArea('nothing'), undefined);
});

test('without a connection only the areas of the app are left', () => {
  const areas = listedAreas({ connected: false, pins: false, simple: false });
  assert.deepEqual(ids(areas), ['interface', 'navigation', 'connection', 'appUpdate', 'help']);
});

test('the PINS areas need PINS', () => {
  const blocks = (pins) =>
    listedAreas({ connected: true, pins, simple: false }).map(({ block }) => block);
  assert.ok(blocks(true).includes('pins'));
  assert.ok(!blocks(false).includes('pins'));
});

test('the simple mode leaves expert areas out, but not the one a page linked to', () => {
  const options = { connected: true, pins: true, simple: true };
  const listed = ids(listedAreas(options));
  for (const id of ['plugins', 'image', 'plateSolver', 'indi', 'software']) {
    assert.ok(!listed.includes(id), id);
  }
  assert.ok(ids(listedAreas({ ...options, openId: 'plateSolver' })).includes('plateSolver'));
});

test('a search finds areas, settings and plugins', () => {
  const areas = listedAreas({ connected: true, pins: true, simple: false });
  const found = (query) =>
    searchAreas(t, areas, query, { plugins: ['Livestack'] }).map(({ area, label }) => [
      area.id,
      label,
    ]);
  assert.deepEqual(found('red light'), [['interface', t('components.settings.redLight.title')]]);
  assert.deepEqual(found('livest'), [['plugins', 'Livestack']]);
  assert.deepEqual(found('location')[0], ['location', null]);
  assert.deepEqual(found('nothing like that'), []);
});
