// The type lists of /sequence/items, /triggers and /conditions as the add pickers show them:
// searched and ranked, grouped by category, plus the recently used and recommended types.
// Shared by the full editor's AddTypeButton and the flow view's type picker.

import { readStored, readStoredJson, writeStored, writeStoredJson } from '@/utils/safeStorage';

// Types without a category end up in this group.
export const OTHER_CATEGORY = 'Sonstige';

// How many recently used types a picker remembers per mode. Few, so that the categories below
// them are in view without scrolling.
export const RECENT_LIMIT = 3;

const RECENT_STORAGE_KEY = 'tns.sequence.recentTypes';
const RECENT_FOLDED_STORAGE_KEY = 'tns.sequence.recentTypesFolded';

// Hand-picked types most sequences need, per picker mode, in the order shown. A type the
// connected NINA does not offer (missing plugin, other version) is simply left out.
export const RECOMMENDED_TYPES = {
  item: [
    'NINA.Sequencer.SequenceItem.Platesolving.Center',
    'NINA.Sequencer.SequenceItem.Imaging.SmartExposure',
    'NINA.Sequencer.SequenceItem.Autofocus.RunAutofocus',
    'NINA.Sequencer.SequenceItem.FilterWheel.SwitchFilter',
    'NINA.Sequencer.SequenceItem.Camera.CoolCamera',
    'NINA.Sequencer.SequenceItem.Utility.WaitForTime',
    'NINA.Sequencer.SequenceItem.Telescope.ParkScope',
    'NINA.Sequencer.SequenceItem.Camera.WarmCamera',
  ],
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

// A global trigger is picked from, and remembered with, the trigger types.
export function typeListMode(mode) {
  return mode === 'global' ? 'trigger' : mode;
}

function tokensOf(query) {
  return (query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
}

// Lower is better; null when the type does not match every word of the query.
function matchRank(type, tokens, phrase) {
  const name = type.Name?.toLowerCase() ?? '';
  const category = type.Category?.toLowerCase() ?? '';
  const description = type.Description?.toLowerCase() ?? '';
  if (!tokens.every((t) => name.includes(t) || category.includes(t) || description.includes(t))) {
    return null;
  }
  if (name.startsWith(phrase)) return 0;
  const words = name.split(/[\s\-_/()]+/);
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return 1;
  if (tokens.every((t) => name.includes(t))) return 2;
  if (tokens.every((t) => name.includes(t) || category.includes(t))) return 3;
  return 4;
}

// The types matching every word of the query in name, category or description, best first:
// names starting with the query, then names whose words start with the words, names
// containing them, category hits and description-only hits. An empty query keeps all, in order.
export function filterTypes(types, query) {
  const list = types ?? [];
  const tokens = tokensOf(query);
  if (!tokens.length) return list;
  const phrase = tokens.join(' ');
  return list
    .map((type, index) => ({ type, index, rank: matchRank(type, tokens, phrase) }))
    .filter((entry) => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.type);
}

// { [category]: types[] } in the order the categories first appear.
export function groupTypes(types) {
  const groups = {};
  for (const type of types ?? []) {
    const category = type.Category ?? OTHER_CATEGORY;
    if (!groups[category]) groups[category] = [];
    groups[category].push(type);
  }
  return groups;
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

// Whether the user folded the recently used types away; one choice for all pickers.
export function readRecentFolded(storage) {
  return readStored(RECENT_FOLDED_STORAGE_KEY, 'false', storage) === 'true';
}

export function rememberRecentFolded(folded, storage) {
  writeStored(RECENT_FOLDED_STORAGE_KEY, folded, storage);
}

// The shortcut groups shown above the categories while nothing is searched: the recently
// used types, then the recommended ones not already listed. Empty groups are left out.
export function quickTypeGroups(types, mode, recentNames) {
  const recent = pickByName(types, recentNames ?? []);
  const seen = new Set(recent.map((type) => type.FullTypeName));
  const recommended = pickByName(types, RECOMMENDED_TYPES[typeListMode(mode)] ?? []).filter(
    (type) => !seen.has(type.FullTypeName)
  );
  return [
    { key: 'recent', types: recent },
    { key: 'recommended', types: recommended },
  ].filter((group) => group.types.length);
}
