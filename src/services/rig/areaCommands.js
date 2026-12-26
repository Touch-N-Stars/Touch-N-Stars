// The commands of the v3 contract (docs/rebuild/CONTRACT.md) that belong to no device: the profile,
// NINA itself and the flats. By area and the action the methods of apiService ask for; see
// deviceCommands.js for what an entry returns.
import { getUrls } from '@/services/api/core';
import { readProfilePath } from '@/composables/useProfileSetting';
import { apiStore } from '@/store/store';
import { finish, put, start } from './commandRunner';
import { imageCommands } from './cameraCommands';
import { readRig } from './rigCommands';

// --- Profile -------------------------------------------------------------------

/**
 * The old way takes every value as text, v3 wants the type the setting has.
 * @param {any} value as the app has it
 * @param {any} current in the profile
 */
export function toProfileValue(value, current) {
  if (typeof current === 'boolean') return String(value).toLowerCase() === 'true';
  // An unset number comes as "NaN".
  if (typeof current === 'number' || current === 'NaN') {
    if (value === null || value === '' || String(value) === 'NaN') return null;
    const number = Number(String(value).replace(',', '.'));
    // No number: the plugin refuses it and says so.
    return Number.isNaN(number) ? value : number;
  }
  // An enum is a text here and takes its number, too.
  if (typeof current === 'string') return typeof value === 'number' ? value : String(value ?? '');
  // Left to the driver until now, such as the gain: the profile does not tell the type.
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return value ?? null;
}

async function changeValue({ settingpath, newValue }) {
  const value = toProfileValue(newValue, readProfilePath(apiStore().profileInfo, settingpath));
  const answer = await start(
    'profile/value',
    { path: settingpath, value },
    { method: 'PUT', type: 'profile.value' }
  );
  return answer.value;
}

const profileCommands = {
  show:
    ({ active }) =>
    async () =>
      active === 'true' ? readRig('profile') : (await readRig('profile/list')).profiles,
  horizon: () => () => readRig('profile/horizon'),
  'change-value': (values) => () => changeValue(values),
  switch:
    ({ profileid }) =>
    async () => {
      const options = { method: 'PUT', type: 'profile.switch' };
      await finish('profile/active', { id: profileid }, options);
    },
  add: () => async () => (await start('profile/add')).id,
  clone:
    ({ profileid }) =>
    async () =>
      (await start('profile/clone', { id: profileid })).id,
  remove:
    ({ profileid }) =>
    () =>
      start(`profile/${encodeURIComponent(profileid)}`, undefined, {
        method: 'DELETE',
        type: 'profile.remove',
      }),
};

// --- NINA ----------------------------------------------------------------------

// As many as the plugin keeps
const MAX_EVENTS = 10000;

// What was read of the event history so far: { url, session, events }
let history = { events: [] };
let reading = null;

async function readNewEvents(url) {
  const known = history.url === url ? history : { events: [] };
  const after = known.events.at(-1)?.id;
  let answer = await readRig(`application/events${after ? `?after=${after}` : ''}`);
  // Another list, counted from 1 again
  if (after && answer.session !== known.session) answer = await readRig('application/events');
  const isMore = answer.session === known.session;
  const events = isMore ? [...known.events, ...answer.events] : answer.events;
  history = { url, session: answer.session, events: events.slice(-MAX_EVENTS) };
  return history.events;
}

/** The whole event history. Only what is new is sent over the network. */
function readEvents() {
  const url = getUrls().API_URL;
  if (reading?.url !== url) {
    const request = readNewEvents(url).finally(() => {
      if (reading?.request === request) reading = null;
    });
    reading = { url, request };
  }
  return reading.request;
}

const applicationCommands = {
  events: () => readEvents,
  plugins: () => async () => (await readRig('application/plugins')).plugins,
  time: () => async () => (await readRig('application')).time,
  start: () => async () => (await readRig('application')).startedAt,
};

// --- Flats ---------------------------------------------------------------------

function toTrainedSetting({ index, filterId, binning, gain, offset, brightness, time }) {
  const [X, Y] = String(binning).split('x').map(Number);
  return {
    index,
    Filter: Number(filterId ?? -1),
    Binning: { X, Y: Y ?? X },
    Gain: Number(gain),
    Offset: Number(offset),
    Brightness: Number(brightness),
    Time: Number(time),
  };
}

const flatsCommands = {
  start: (run) => async () => {
    // The old address ignores them, v3 refuses them: there is no panel to cover the sky.
    const darkCount = run.mode === 'SkyFlat' ? 0 : run.darkCount;
    await start('flats/start', { ...run, darkCount });
  },
  stop: () => () => start('flats/stop'),
  'trained-settings': () => async () => (await readRig('flats/trained-settings')).settings,
  'add-trained-setting': () => () => start('flats/add-trained-setting'),
  'update-trained-setting': (values) => put('flats/trained-setting', toTrainedSetting(values)),
  'remove-trained-setting':
    ({ index }) =>
    () =>
      start('flats/remove-trained-setting', { index }),
};

export const AREAS = {
  profile: profileCommands,
  application: applicationCommands,
  flats: flatsCommands,
  images: imageCommands,
};
