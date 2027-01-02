import test from 'node:test';
import assert from 'node:assert/strict';

const {
  filterTypes,
  groupTypes,
  insertPlace,
  RECENT_LIMIT,
  RECOMMENDED_TYPES,
  quickTypeGroups,
  readRecentTypeNames,
  rememberRecentType,
  typeGroup,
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

const N = 'NINA.Sequencer.';
// Names and descriptions as a German N.I.N.A. sends them.
const GERMAN = [
  ['Teleskop parken', 'Teleskop', 'SequenceItem.Telescope.ParkScope'],
  ['Teleskop ausparken', 'Teleskop', 'SequenceItem.Telescope.UnparkScope'],
  ['Nachführung setzen', 'Teleskop', 'SequenceItem.Telescope.SetTracking'],
  ['Kamera kühlen', 'Kamera', 'SequenceItem.Camera.CoolCamera'],
  ['Belichtung ausführen', 'Kamera', 'SequenceItem.Imaging.TakeExposure'],
  ['Filter wechseln', 'Filterrad', 'SequenceItem.FilterWheel.SwitchFilter'],
  ['AF nach # Belichtungen', 'Okularauszug', 'Trigger.Autofocus.AutofocusAfterExposures'],
  ['Dither', 'Guider', 'SequenceItem.Guider.Dither'],
  ['Nachrichtenfeld', 'Hilfsmittel', 'SequenceItem.Utility.MessageBox', 'Mit Standardknopf'],
].map(([Name, Category, type, Description]) => ({
  Name,
  Category,
  FullTypeName: N + type,
  Description,
}));
const search = (query, locale = 'de') => filterTypes(GERMAN, query, locale).map((t) => t.Name);

test('filterTypes: finds a type by what the app and its users call it', () => {
  assert.deepEqual(search('montierung'), [
    'Teleskop parken',
    'Teleskop ausparken',
    'Nachführung setzen',
  ]);
  assert.deepEqual(search('entparken'), ['Teleskop ausparken']);
  assert.deepEqual(search('dithern'), ['Dither']);
  assert.deepEqual(search('filterwechsel'), ['Filter wechseln']);
  assert.deepEqual(search('autofokus'), ['AF nach # Belichtungen']);
});

test('filterTypes: English words work whatever the language of app and N.I.N.A.', () => {
  assert.deepEqual(search('tracking', 'fr'), ['Nachführung setzen']);
  assert.deepEqual(search('autofocus'), ['AF nach # Belichtungen']);
  assert.deepEqual(search('take exposure'), ['Belichtung ausführen']);
});

test('filterTypes: umlauts, compounds and small typing slips do not matter', () => {
  for (const query of ['kühlen', 'kuhlen', 'KUEHLEN', 'kühln']) {
    assert.deepEqual(search(query), ['Kamera kühlen'], query);
  }
  assert.equal(search('belichtug')[0], 'Belichtung ausführen');
  assert.deepEqual(search('auto fokus'), ['AF nach # Belichtungen']);
  const flip = [{ Name: 'Meridian Flip', FullTypeName: 'x' }];
  assert.equal(filterTypes(flip, 'meridianflip').length, 1);
});

test('filterTypes: no match inside a word of the description, and none for short slips', () => {
  assert.ok(!search('dark').includes('Nachrichtenfeld'));
  assert.deepEqual(search('dith'), ['Dither']);
  assert.deepEqual(search('xyz'), []);
});

test('filterTypes: words of a language written without spaces', () => {
  const types = [{ Name: '相机', Description: '将相机冷却到指定温度', FullTypeName: 'x' }];
  assert.equal(filterTypes(types, '温度', 'cn').length, 1);
});

test('filterTypes: every app language brings its own words', () => {
  const unpark = [{ Name: 'x', FullTypeName: N + 'SequenceItem.Telescope.UnparkScope' }];
  const mount = {
    ca: 'muntura',
    cn: '赤道仪',
    cz: 'montáž',
    de: 'montierung',
    en: 'mount',
    es: 'montura',
    fr: 'monture',
    it: 'montatura',
    ja: '赤道儀',
    ko: '마운트',
    nl: 'montering',
    pl: 'montaż',
    pt: 'montagem',
    uk: 'монтування',
  };
  for (const [locale, word] of Object.entries(mount)) {
    assert.equal(filterTypes(unpark, word, locale).length, 1, locale);
  }
});

test('typeGroup: by task; what is unknown is a tool of N.I.N.A. or belongs to a plugin', () => {
  const group = (name) => typeGroup({ FullTypeName: name });
  assert.equal(group(N + 'SequenceItem.Camera.CoolCamera'), 'camera');
  assert.equal(group(N + 'SequenceItem.Platesolving.Center'), 'mount');
  assert.equal(group(N + 'SequenceItem.FilterWheel.SwitchFilter'), 'focus');
  assert.equal(group(N + 'Trigger.Autofocus.AutofocusAfterTimeTrigger'), 'focus');
  assert.equal(group(N + 'SequenceItem.Switch.SetSwitchValue'), 'devices');
  assert.equal(group(N + 'SequenceItem.SafetyMonitor.WaitUntilSafe'), 'wait');
  assert.equal(group(N + 'Container.SequentialContainer'), 'flow');
  assert.equal(group('Some.Plugin.Dome.OpenAll'), 'plugins');
  assert.equal(group('NINA.Plugins.PolarAlignment.Instructions.PolarAlignment'), 'mount');
  assert.equal(group(undefined), 'plugins');
});

test('groupTypes: fixed order, no empty groups, plugins together, nothing lost', () => {
  const plugins = [
    { Name: 'P1', Category: 'Zeta', FullTypeName: 'z.a' },
    { Name: 'P2', Category: 'Alpha', FullTypeName: 'a.a' },
    { Name: 'P3', Category: 'Zeta', FullTypeName: 'z.b' },
  ];
  const groups = groupTypes([...plugins, ...GERMAN]);
  assert.deepEqual(
    groups.map((g) => g.key),
    ['camera', 'mount', 'focus', 'guiding', 'flow', 'plugins']
  );
  assert.deepEqual(names(groups.at(-1).types), ['a.a', 'z.a', 'z.b']);
  assert.equal(groups.flatMap((g) => g.types).length, plugins.length + GERMAN.length);
});

test('groupTypes: conditions make one group', () => {
  const groups = groupTypes([
    { FullTypeName: N + 'Conditions.LoopCondition' },
    { FullTypeName: N + 'Conditions.SafetyMonitorCondition' },
  ]);
  assert.deepEqual(
    groups.map((g) => g.key),
    ['all']
  );
});

test('insertPlace: start, end, between the targets and inside one', () => {
  const area = (name, Id, Items) => ({ FullTypeName: `${N}Container.${name}`, Id, Items });
  const data = [
    { Id: 'root' },
    area('StartAreaContainer', 's', [{ Id: 's1', Items: [{ Id: 's2' }] }]),
    area('TargetAreaContainer', 't', [{ Id: 't1', Items: [{ Id: 't2' }] }]),
    area('EndAreaContainer', 'e', []),
  ];
  assert.equal(insertPlace(data, 's', null), 'start');
  assert.equal(insertPlace(data, 's2', true), 'start');
  assert.equal(insertPlace(data, 't', null), 'targets');
  assert.equal(insertPlace(data, 't1', true), 'targets');
  assert.equal(insertPlace(data, 't1', null), 'target');
  assert.equal(insertPlace(data, 't2', false), 'target');
  assert.equal(insertPlace(data, 'e', null), 'end');
  assert.equal(insertPlace([], 'x', null), 'target');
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
  assert.deepEqual(recent, ['4', '6', '5', '3']);

  rememberRecentType('global', 't1', storage);
  assert.deepEqual(readRecentTypeNames('trigger', storage), ['t1']);
  assert.equal(readRecentTypeNames('item', storage)[0], '4');
});

test('readRecentTypeNames: a longer list of an older version is cut', () => {
  const storage = memoryStorage();
  storage.setItem('tns.sequence.recentTypes', '{"item":["1","2","3","4","5"]}');
  assert.deepEqual(readRecentTypeNames('item', storage), ['1', '2', '3', '4']);
});

test('readRecentTypeNames: broken storage gives an empty list', () => {
  const storage = memoryStorage();
  storage.setItem('tns.sequence.recentTypes', '{"item":"nope"}');
  assert.deepEqual(readRecentTypeNames('item', storage), []);
  storage.setItem('tns.sequence.recentTypes', 'not json');
  assert.deepEqual(readRecentTypeNames('item', storage), []);
});

test('quickTypeGroups: recommended in fixed order, then recent ones not among them', () => {
  const [first, second] = RECOMMENDED_TYPES.trigger;
  const types = [
    { Name: 'Second', FullTypeName: second },
    { Name: 'First', FullTypeName: first },
    { Name: 'Other', FullTypeName: 'other' },
  ];
  const groups = quickTypeGroups(types, 'global', ['other', first, 'gone']);
  assert.deepEqual(
    groups.map((g) => [g.key, names(g.types)]),
    [
      ['recommended', [first, second]],
      ['recent', ['other']],
    ]
  );
  assert.deepEqual(quickTypeGroups([], 'item', []), []);
});

test('quickTypeGroups: steps depend on the place', () => {
  const warm = N + 'SequenceItem.Camera.WarmCamera';
  const cool = N + 'SequenceItem.Camera.CoolCamera';
  const types = [warm, cool].map((FullTypeName) => ({ FullTypeName }));
  const offered = (place) => names(quickTypeGroups(types, 'item', [], place)[0].types);
  assert.deepEqual(offered('start'), [cool]);
  assert.deepEqual(offered('end'), [warm]);
});
