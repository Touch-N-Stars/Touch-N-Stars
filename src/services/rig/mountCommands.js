// The commands of the mount and of the sequence over the v3 contract (docs/rebuild/CONTRACT.md,
// "Mount commands" and "Sequence commands"), by the action the methods of apiService ask for. See
// deviceCommands.js for what an entry returns. Moving by hand is in mountSteering.js.
//
// None of them is ever sent twice, and the stop waits for nothing.
import { getUrls, simpleGetRequest } from '@/services/api/core';
import { apiStore } from '@/store/store';
import { finish, post, put, start } from './commandRunner';
import liveState from './liveState';
import { readRig, RigCommandError } from './rigCommands';
import rigJobs from './rigJobs';

// The stop answers when the mount stands, which some drivers take long to say.
const STOP_TIMEOUT_MS = 50000;
// A start answers when the sequence runs, loading a big one takes a while.
const SEQUENCE_TIMEOUT_MS = 60000;
// How long the job that has replaced another one may take to show up
const REPLACED_MS = 3000;

// By the numbers of the ninaAPI
const TRACKING_MODES = ['Sidereal', 'Lunar', 'Solar', 'King', 'Stopped'];

const isTrue = (value) => String(value) === 'true';
/** v3 refuses an angle that is out of range, the old way brought it back. */
function toCircle(degrees) {
  const angle = Number(degrees);
  return angle >= 0 && angle < 360 ? angle : ((angle % 360) + 360) % 360;
}
const toPosition = ({ ra, dec }) => ({ rightAscension: toCircle(ra), declination: Number(dec) });

export const mountCommands = {
  // The callers wait until the mount is there.
  slew: ({ center, rotate, rotationAngle, ...position }) => {
    const isRotating = isTrue(rotate);
    const body = { ...toPosition(position), center: isTrue(center) || isRotating };
    if (isRotating) body.positionAngle = toCircle(rotationAngle);
    return () => finish('mount/slew', body);
  },
  'slew/stop': () => () => start('mount/stop', {}, { timeout: STOP_TIMEOUT_MS }),
  park: () => post('mount/park'),
  home: () => post('mount/home'),
  // To its end: what follows it, a slew or the tracking, would be refused or lost meanwhile.
  unpark: () => async () => {
    const parking = parkingEnds();
    if (parking) await parking;
    await finish('mount/unpark');
  },
  tracking: ({ mode }) => put('mount/tracking', { mode: TRACKING_MODES[mode] }),
  'set-park-position': () => post('mount/set-park-position'),
  sync: (position) => post('mount/sync', toPosition(position)),
};

/**
 * The mount says that it is parked a few seconds before the job of the parking is over, and refuses
 * to unpark until then. While it still moves there is nothing to wait for: the refusal is right.
 */
function parkingEnds() {
  const type = 'mount.park';
  const jobId = rigJobs.running(type);
  if (!jobId || !apiStore().mountInfo.AtPark) return null;
  return rigJobs.follow(type, jobId).catch((error) => {
    if (error.isObsolete) throw error;
  });
}

/** The content as the editor reads it. The callers look for steps, targets and what is running. */
async function readSequence() {
  const answer = await simpleGetRequest(`${getUrls().API_URL}sequence/current`, {
    suppressErrorToast: true,
  });
  if (Array.isArray(answer)) return answer;
  // None is loaded.
  if (answer?.StatusCode === 400) return [];
  throw new RigCommandError({ status: answer?.StatusCode, message: answer?.Error ?? 'no answer' });
}

export const sequenceCommands = {
  json: () => !liveState.isGivenUp && readSequence,
  state: () => !liveState.isGivenUp && readSequence,
  start: () => async () => {
    try {
      return await start(
        'sequence/start',
        { skipValidation: true },
        { timeout: SEQUENCE_TIMEOUT_MS }
      );
    } catch (error) {
      if (error.code !== 'sequence.startCanceled') throw error;
      // Somebody wanted it.
      throw new RigCommandError({ message: error.message, isCanceled: true });
    }
  },
  stop: () => stopSequence,
  reset: () => post('sequence/reset'),
  skip: ({ type }) => post('sequence/skip', { to: type === 'ToEnd' ? 'end' : 'next' }),
  'list-available': () => async () => (await readRig('sequence/available')).sequences,
  load: ({ sequenceName }) => load({ name: sequenceName.replaceAll('\\', '/') }),
  'load-content': ({ content }) =>
    load({ content: typeof content === 'string' ? JSON.parse(content) : content }),
  'set-target': ({ name, index, rotation, ...position }) =>
    put('sequence/target', {
      index: Number(index),
      name,
      ...toPosition(position),
      positionAngle: toCircle(rotation),
    }),
};

/**
 * To its end: what comes next, such as parking, must not meet a step that still runs. Another stop
 * replaces the job of this one, which then waits for that.
 */
async function stopSequence() {
  const type = 'sequence.stop';
  let { jobId } = await start('sequence/stop');
  for (;;) {
    try {
      await rigJobs.follow(type, jobId);
      return;
    } catch (error) {
      jobId = error.isCanceled && (await rigJobs.appears(type, REPLACED_MS));
      if (!jobId) throw error;
    }
  }
}

function load(body) {
  return () => start('sequence/load', body, { timeout: SEQUENCE_TIMEOUT_MS });
}
