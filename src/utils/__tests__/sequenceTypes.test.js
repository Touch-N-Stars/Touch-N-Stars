import test from 'node:test';
import assert from 'node:assert/strict';

const {
  filterTypes,
  groupTypes,
  OTHER_CATEGORY,
  RECENT_LIMIT,
  RECOMMENDED_TYPES,
  quickTypeGroups,
  readRecentFolded,
  readRecentTypeNames,
  rememberRecentFolded,
  rememberRecentType,
  typeListMode,
} = await import('@/utils/sequenceTypes');

const TYPES = [
  { Name: 'Take Exposure', Category: 'Camera', FullTypeName: 'a' },
  { Name: 'Cool Camera', Category: 'Camera', FullTypeName: 'b' },
  { Name: 'Slew', Category: 'Telescope', FullTypeName: 'c', Description: 'Moves the mount' },
  { Name: 'Plugin Thing', FullTypeName: 'd' },
];

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

const names = (types) => types.map((t) => t.FullTypeName);

test('filterTypes: matches name, category or description, case ignored; empty keeps all', () => {
  assert.equal(filterTypes(TYPES, '').length, 4);
  assert.equal(filterTypes(TYPES, '  ').length, 4);
  assert.deepEqual(names(filterTypes(TYPES, 'slew')), ['c']);
  assert.deepEqual(names(filterTypes(TYPES, 'MOUNT')), ['c']);
  assert.deepEqual(filterTypes(undefined, 'x'), []);
});

test('filterTypes: every word must match, in any order', () => {
  const types = [
    { Name: 'Autofocus After HFR Increase', Category: 'Focuser', FullTypeName: 'hfr' },
    { Name: 'Autofocus After Time', Category: 'Focuser', FullTypeName: 'time' },
  ];
  assert.deepEqual(names(filterTypes(types, 'hfr auto')), ['hfr']);
  assert.deepEqual(names(filterTypes(types, 'auto xyz')), []);
});

test('filterTypes: ranks name start, word start, name, category, description', () => {
  const types = [
    {
      Name: 'Run Script',
      Category: 'Utility',
      Description: 'calls camera tool',
      FullTypeName: 'desc',
    },
    { Name: 'Take Exposure', Category: 'Camera', FullTypeName: 'cat' },
    { Name: 'Warm Camera', Category: 'Camera', FullTypeName: 'word' },
    { Name: 'Supercamera Sync', Category: 'X', FullTypeName: 'inner' },
    { Name: 'Camera Cooler', Category: 'Camera', FullTypeName: 'start' },
  ];
  assert.deepEqual(names(filterTypes(types, 'camera')), ['start', 'word', 'inner', 'cat', 'desc']);
});

test('groupTypes: by category in order of appearance, uncategorized last group', () => {
  const groups = groupTypes(TYPES);
  assert.deepEqual(Object.keys(groups), ['Camera', 'Telescope', OTHER_CATEGORY]);
  assert.equal(groups.Camera.length, 2);
});

test('typeListMode: a global trigger is a trigger', () => {
  assert.equal(typeListMode('global'), 'trigger');
  assert.equal(typeListMode('item'), 'item');
});

test('rememberRecentType: newest first, no duplicates, limited, per mode', () => {
  const storage = memoryStorage();
  assert.deepEqual(readRecentTypeNames('item', storage), []);
  for (const n of ['1', '2', '3', '4', '5', '6']) rememberRecentType('item', n, storage);
  rememberRecentType('item', '4', storage);
  const recent = readRecentTypeNames('item', storage);
  assert.equal(recent.length, RECENT_LIMIT);
  assert.deepEqual(recent, ['4', '6', '5']);

  rememberRecentType('global', 't1', storage);
  assert.deepEqual(readRecentTypeNames('trigger', storage), ['t1']);
  assert.equal(readRecentTypeNames('item', storage)[0], '4');
});

test('readRecentTypeNames: a longer list of an older version is cut', () => {
  const storage = memoryStorage();
  storage.setItem('tns.sequence.recentTypes', '{"item":["1","2","3","4","5"]}');
  assert.deepEqual(readRecentTypeNames('item', storage), ['1', '2', '3']);
});

test('readRecentTypeNames: broken storage gives an empty list', () => {
  const storage = memoryStorage();
  storage.setItem('tns.sequence.recentTypes', '{"item":"nope"}');
  assert.deepEqual(readRecentTypeNames('item', storage), []);
  storage.setItem('tns.sequence.recentTypes', 'not json');
  assert.deepEqual(readRecentTypeNames('item', storage), []);
});

test('recently used types: open until folded, and the choice is remembered', () => {
  const storage = memoryStorage();
  assert.equal(readRecentFolded(storage), false);
  rememberRecentFolded(true, storage);
  assert.equal(readRecentFolded(storage), true);
  rememberRecentFolded(false, storage);
  assert.equal(readRecentFolded(storage), false);
});

test('quickTypeGroups: recent first, recommended without them, unknown types dropped', () => {
  const [first, second] = RECOMMENDED_TYPES.trigger;
  const types = [
    { Name: 'First', FullTypeName: first },
    { Name: 'Second', FullTypeName: second },
    { Name: 'Other', FullTypeName: 'other' },
  ];
  const groups = quickTypeGroups(types, 'global', ['other', first, 'gone']);
  assert.deepEqual(
    groups.map((g) => [g.key, names(g.types)]),
    [
      ['recent', ['other', first]],
      ['recommended', [second]],
    ]
  );
  assert.deepEqual(quickTypeGroups([], 'item', []), []);
});
