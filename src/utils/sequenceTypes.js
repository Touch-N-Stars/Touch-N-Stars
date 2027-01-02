// The type lists of /sequence/items, /triggers and /conditions as the add picker shows them:
// searched and ranked, grouped by task, plus the recently used types and those that fit the
// place the insert goes to. Shared by the full editor and the flow view.

import { readStoredJson, writeStoredJson } from '@/utils/safeStorage';
import { searchWords } from '@/utils/sequenceSearchWords';
import { END_AREA_TYPE, START_AREA_TYPE } from '@/utils/sequenceSimple';
import { DSO_CONTAINER_TYPE } from '@/utils/sequenceTargets';

// How many recently used types the picker remembers per mode. An even number fills its two
// columns; more would push the groups out of view.
export const RECENT_LIMIT = 4;

const RECENT_STORAGE_KEY = 'tns.sequence.recentTypes';

// Hand-picked types per picker mode, in the order shown; for steps also per place in the
// sequence (see insertPlace). A type the connected N.I.N.A. does not offer (missing plugin,
// other version) is simply left out.
const STEPS = {
  start: [
    'NINA.Sequencer.SequenceItem.Camera.CoolCamera',
    'NINA.Sequencer.SequenceItem.Telescope.UnparkScope',
    'NINA.Sequencer.SequenceItem.Utility.WaitForTime',
    'NINA.Sequencer.SequenceItem.Autofocus.RunAutofocus',
    'NINA.Sequencer.SequenceItem.Connect.ConnectAllEquipment',
    'NINA.Sequencer.SequenceItem.FlatDevice.OpenCover',
  ],
  targets: [
    DSO_CONTAINER_TYPE,
    'NINA.Sequencer.SequenceItem.Utility.WaitForTime',
    'NINA.Sequencer.Container.SequentialContainer',
    'NINA.Sequencer.SequenceItem.Autofocus.RunAutofocus',
  ],
  target: [
    'NINA.Sequencer.SequenceItem.Platesolving.Center',
    'NINA.Sequencer.SequenceItem.Imaging.SmartExposure',
    'NINA.Sequencer.SequenceItem.Autofocus.RunAutofocus',
    'NINA.Sequencer.SequenceItem.Guider.StartGuiding',
    'NINA.Sequencer.SequenceItem.FilterWheel.SwitchFilter',
    'NINA.Sequencer.SequenceItem.Utility.WaitForAltitude',
  ],
  end: [
    'NINA.Sequencer.SequenceItem.Camera.WarmCamera',
    'NINA.Sequencer.SequenceItem.Telescope.ParkScope',
    'NINA.Sequencer.SequenceItem.Guider.StopGuiding',
    'NINA.Sequencer.SequenceItem.FlatDevice.CloseCover',
    'NINA.Sequencer.SequenceItem.Connect.DisconnectAllEquipment',
  ],
};
export const RECOMMENDED_TYPES = {
  item: STEPS,
  trigger: [
    'NINA.Sequencer.Trigger.MeridianFlip.MeridianFlipTrigger',
    'NINA.Sequencer.Trigger.Autofocus.AutofocusAfterHFRIncreaseTrigger',
    'NINA.Sequencer.Trigger.Autofocus.AutofocusAfterTemperatureChangeTrigger',
    'NINA.Sequencer.Trigger.Guider.DitherAfterExposures',
    'NINA.Sequencer.Trigger.Guider.RestoreGuiding',
    'NINA.Sequencer.Trigger.Platesolving.CenterAfterDriftTrigger',
  ],
  condition: [
    'NINA.Sequencer.Conditions.LoopCondition',
    'NINA.Sequencer.Conditions.TimeCondition',
    'NINA.Sequencer.Conditions.AltitudeCondition',
    'NINA.Sequencer.Conditions.SunAltitudeCondition',
    'NINA.Sequencer.Conditions.SafetyMonitorCondition',
  ],
};

/**
 * Where in the sequence an insert lands: 'start', 'end', 'targets' (between the targets) or
 * 'target' (inside one, or in any other container of the middle area). `targetId` and
 * `insertAfter` are those of sequence/add: without insertAfter the target is the container
 * itself, otherwise a neighbour in the same list.
 */
export function insertPlace(data, targetId, insertAfter) {
  const inside = insertAfter === null || insertAfter === undefined;
  const contains = (container) =>
    (inside && container.Id === targetId) ||
    (container.Items ?? []).some((item) => item.Id === targetId || contains(item));
  const area = (data ?? []).slice(1).find(contains);
  if (area?.FullTypeName === START_AREA_TYPE) return 'start';
  if (area?.FullTypeName === END_AREA_TYPE) return 'end';
  const direct =
    area &&
    (inside ? area.Id === targetId : (area.Items ?? []).some((item) => item.Id === targetId));
  return direct ? 'targets' : 'target';
}

// A global trigger is picked from, and remembered with, the trigger types.
export function typeListMode(mode) {
  return mode === 'global' ? 'trigger' : mode;
}

// Case, accents and umlauts do not matter: "kühlen", "Kuhlen" and "KÜHLEN" are the same.
function fold(text) {
  return (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase();
}

function wordsOf(text) {
  return text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// Languages written without spaces have no word starts to look for.
const NO_WORD_BREAKS = /[\u3040-\u30ff\u3400-\u9fff]/;

// Each word of the query with the spellings it stands for: "kuehlen" is typed for "kühlen".
function tokensOf(query) {
  return fold(query)
    .split(/[\s\-_/]+/)
    .filter(Boolean)
    .map((word) => [...new Set([word, word.replace(/([aou])e/g, '$1')])]);
}

// Number of typing slips between two words: a wrong, missing, extra or swapped letter.
function slips(a, b) {
  let beforeLast = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
      }
    }
    beforeLast = last;
    last = row;
  }
  return last[b.length];
}

// Whether `typed` is the beginning of `word` but for a slip, two in a long word. Short words
// are too much alike for that.
function nearlyStarts(word, typed) {
  if (typed.length < 5) return false;
  const allowed = typed.length >= 9 ? 2 : 1;
  for (let length = typed.length - 1; length <= typed.length + 1; length++) {
    if (length <= word.length && slips(word.slice(0, length), typed) <= allowed) return true;
  }
  return false;
}

function searchable(type, locale) {
  const name = fold(type.Name);
  const nameWords = wordsOf(name);
  // The class name is English in every N.I.N.A.: "RunAutofocus".
  const className = (type.FullTypeName ?? '').split('.').at(-1);
  const known = fold(searchWords(type.FullTypeName, locale));
  return {
    name,
    nameWords,
    joinedName: nameWords.join(''),
    category: fold(type.Category),
    extraWords: wordsOf(`${known} ${fold(className.replace(/([a-z\d])([A-Z])/g, '$1 $2'))}`),
    description: fold(type.Description),
  };
}

// Lower is better; null when the type does not match every word of the query.
function matchRank(entry, tokens) {
  const every = (matches) => tokens.every((spellings) => spellings.some(matches));
  const inName = (word) => entry.name.includes(word);
  const inExtra = (word) =>
    entry.category.includes(word) || entry.extraWords.some((w) => w.startsWith(word));
  const descriptionWords = wordsOf(entry.description);
  const inDescription = (word) =>
    NO_WORD_BREAKS.test(word)
      ? entry.description.includes(word)
      : descriptionWords.some((w) => w.startsWith(word));

  const phrase = tokens.map(([word]) => word).join(' ');
  if (entry.name.startsWith(phrase)) return 0;
  if (every((word) => entry.nameWords.some((w) => w.startsWith(word)))) return 1;
  // "auto fokus" is typed for "Autofokus", "meridianflip" for "Meridian Flip".
  if (every(inName) || entry.joinedName.includes(phrase.replaceAll(' ', ''))) return 2;
  if (every((word) => inName(word) || inExtra(word))) return 3;
  if (every((word) => inName(word) || inExtra(word) || inDescription(word))) return 4;
  return null;
}

function matchesWithSlips(entry, tokens) {
  const words = [...entry.nameWords, ...entry.extraWords];
  return tokens.every((spellings) =>
    spellings.some((typed) => words.some((w) => w.startsWith(typed) || nearlyStarts(w, typed)))
  );
}

/**
 * The types matching every word of the query, best first: names starting with the query, names
 * whose words start with the words, names containing them, then what else the type is called
 * (see sequenceSearchWords.js) and its category, then its description. Only when nothing
 * matches, words with a typing slip count. An empty query keeps all, in order.
 */
export function filterTypes(types, query, locale) {
  const list = types ?? [];
  const tokens = tokensOf(query);
  if (!tokens.length) return list;
  const entries = list.map((type, index) => ({ type, index, text: searchable(type, locale) }));
  const ranked = entries
    .map((entry) => ({ ...entry, rank: matchRank(entry.text, tokens) }))
    .filter((entry) => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index);
  // sort() keeps the order of equals: names that start like the query first, then the rest.
  const startsAlike = (entry) => tokens[0].some((typed) => nearlyStarts(entry.text.name, typed));
  const found = ranked.length
    ? ranked
    : entries
        .filter((entry) => matchesWithSlips(entry.text, tokens))
        .sort((a, b) => startsAlike(b) - startsAlike(a));
  return found.map((entry) => entry.type);
}

// The groups of the picker by task, in the order shown. N.I.N.A.'s own categories follow its
// class structure and language; these are the same in every installation.
export const TYPE_GROUPS = [
  'camera',
  'mount',
  'focus',
  'guiding',
  'wait',
  'flats',
  'devices',
  'flow',
  'plugins',
];

// The first part of the FullTypeName that fits decides.
const GROUP_RULES = [
  ['NINA.Plugins.PolarAlignment', 'mount'],
  ['Utility.Wait', 'wait'],
  ['WaitUntilSafe', 'wait'],
  ['SequenceItem.Imaging', 'camera'],
  ['SequenceItem.Camera', 'camera'],
  ['Platesolving', 'mount'],
  ['Telescope', 'mount'],
  ['MeridianFlip', 'mount'],
  ['Rotator', 'mount'],
  ['Autofocus', 'focus'],
  ['Focuser', 'focus'],
  ['FilterWheel', 'focus'],
  ['Guider', 'guiding'],
  ['FlatDevice', 'flats'],
  ['Dome', 'devices'],
  ['Switch', 'devices'],
  ['Connect', 'devices'],
  ['SafetyMonitor', 'devices'],
];

export function typeGroup(type) {
  const name = type?.FullTypeName ?? '';
  const rule = GROUP_RULES.find(([part]) =>
    // Plugins name their classes freely, so the short parts only count for N.I.N.A.'s own.
    part.startsWith('NINA.') ? name.startsWith(part) : isBuiltIn(name) && name.includes(part)
  );
  if (rule) return rule[1];
  return isBuiltIn(name) ? 'flow' : 'plugins';
}

function isBuiltIn(fullTypeName) {
  return fullTypeName.startsWith('NINA.Sequencer.');
}

// The types by group as [{ key, types }], empty groups left out. A list that makes a single
// group is called 'all'. Sorted by name, plugin types by plugin first.
export function groupTypes(types) {
  const byGroup = new Map(TYPE_GROUPS.map((key) => [key, []]));
  for (const type of types ?? []) {
    // Conditions share one group: they are few and all answer "how long".
    const group = isCondition(type) ? 'flow' : typeGroup(type);
    byGroup.get(group).push(type);
  }
  const compare = (a, b) => (a ?? '').localeCompare(b ?? '');
  for (const [key, list] of byGroup) {
    list.sort(
      (a, b) => (key === 'plugins' && compare(a.Category, b.Category)) || compare(a.Name, b.Name)
    );
  }
  const groups = [...byGroup]
    .filter(([, list]) => list.length)
    .map(([key, list]) => ({ key, types: list }));
  return groups.length === 1 ? [{ key: 'all', types: groups[0].types }] : groups;
}

function isCondition(type) {
  return (type.FullTypeName ?? '').startsWith('NINA.Sequencer.Conditions.');
}

function pickByName(types, names) {
  const byName = new Map((types ?? []).map((type) => [type.FullTypeName, type]));
  return names.map((name) => byName.get(name)).filter(Boolean);
}

// FullTypeNames of the recently picked types of a mode, newest first.
export function readRecentTypeNames(mode, storage) {
  const names = readStoredJson(RECENT_STORAGE_KEY, {}, storage)[typeListMode(mode)];
  // Sliced on reading too: older versions stored more.
  return Array.isArray(names)
    ? names.filter((n) => typeof n === 'string').slice(0, RECENT_LIMIT)
    : [];
}

export function rememberRecentType(mode, fullTypeName, storage) {
  if (!fullTypeName) return;
  const listMode = typeListMode(mode);
  const all = readStoredJson(RECENT_STORAGE_KEY, {}, storage);
  const previous = readRecentTypeNames(listMode, storage).filter((n) => n !== fullTypeName);
  all[listMode] = [fullTypeName, ...previous].slice(0, RECENT_LIMIT);
  writeStoredJson(RECENT_STORAGE_KEY, all, storage);
}

// The shortcuts shown above the groups while nothing is searched: the types that fit the place
// (only steps have one), always in the same order, then the recently used ones not among them.
// Empty groups are left out.
export function quickTypeGroups(types, mode, recentNames, place = 'target') {
  const listMode = typeListMode(mode);
  const names =
    listMode === 'item' ? RECOMMENDED_TYPES.item[place] : (RECOMMENDED_TYPES[listMode] ?? []);
  const recent = (recentNames ?? []).filter((name) => !names.includes(name));
  return [
    { key: 'recommended', types: pickByName(types, names) },
    { key: 'recent', types: pickByName(types, recent) },
  ].filter((group) => group.types.length);
}
