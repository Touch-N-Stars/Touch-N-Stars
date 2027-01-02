// The commands of the two cameras and the pictures over the v3 contract (docs/rebuild/CONTRACT.md,
// "Camera commands" and "Image commands"), by the action the methods of apiService ask for. See
// deviceCommands.js for what an entry returns.
import { getUrls } from '@/services/api/core';
import { apiStore } from '@/store/store';
import { slotForPath } from '@/utils/deviceSlots';
import { cancel, cancelJob, finish, post, put, start } from './commandRunner';
import { rigErrorText } from './errorTexts';
import { livestackPicture } from './livestackOverV3';
import liveState from './liveState';
import { toHistoryEntry, toPlateSolveResult } from './oldShapes';
import { readRig, readRigPicture, RigCommandError } from './rigCommands';
import rigJobs from './rigJobs';

// What the old way answers while an exposure is not over
const IN_PROGRESS = 'Capture already in progress';
const NONE_YET = 'No capture processed';
// The size guideCameraCapture() asks the old way for
const GUIDE_IMAGE_SIZE = 1280;
const SMALLEST_PICTURE = 16;

const typeOf = (topic) => `${topic}.capture`;

// --- Taking pictures -----------------------------------------------------------

// Topic -> the last capture this app has asked for: { url, id, isSending, isAborted }
const captures = new Map();
// How long a capture whose answer was lost is looked for when it was aborted meanwhile
const LOST_MS = 10000;

const canceledCapture = (message) => new RigCommandError({ message, isCanceled: true });

/** The last capture of a camera, whoever started it, as a job of the contract. */
async function lastCapture(topic) {
  const job = rigJobs.last(typeOf(topic));
  if (job) return job;
  const own = captures.get(topic);
  if (!own?.id || own.url !== getUrls().API_URL) return undefined;
  return readRig(`jobs/${encodeURIComponent(own.id)}`);
}

async function capture(topic, body) {
  const type = typeOf(topic);
  const own = { url: getUrls().API_URL, id: null, isSending: false, isAborted: false };
  captures.set(topic, own);
  // The picture of the one before is there, which is when a loop goes on, but it is still being saved
  // or measured. Only one is taken at a time.
  const previous = rigJobs.running(type);
  if (previous && rigJobs.get(previous)?.progress?.image) {
    await rigJobs.follow(type, previous).catch((error) => {
      if (error.isObsolete) throw error;
    });
  }
  if (own.isAborted || own.url !== getUrls().API_URL) {
    throw canceledCapture('canceled before it was sent');
  }
  own.isSending = true;
  try {
    const { jobId } = await start(`${topic}/capture`, body);
    own.id = jobId;
  } catch (error) {
    if (own.isAborted && !error.status && !error.isObsolete) await cancel(type, LOST_MS);
    throw error;
  } finally {
    own.isSending = false;
  }
  if (own.isAborted) {
    // The abort may have been carried out before the capture had begun.
    await cancelJob(own.id);
    throw canceledCapture('aborted while it was sent');
  }
  return own.id;
}

async function captureToTheEnd(topic, body) {
  return rigJobs.follow(typeOf(topic), await capture(topic, body));
}

function toCaptureBody(topic, { duration, gain, ...more }) {
  const body = { duration: Number(duration), ...more };
  // Without it the one set in NINA is taken, which is what -1 means too. The old way ignores a gain
  // the camera does not take, v3 refuses it.
  const isGiven = gain !== null && gain !== '' && Number(gain) >= 0;
  const { CanSetGain } = apiStore()[slotForPath(topic).infoKey] ?? {};
  return isGiven && CanSetGain !== false ? { ...body, gain: Number(gain) } : body;
}

const toCaptureResult = ({ solve } = {}) =>
  solve ? { PlateSolveResult: toPlateSolveResult(solve) } : {};

async function readCaptureResult(topic) {
  if (rigJobs.running(typeOf(topic))) return IN_PROGRESS;
  const job = await lastCapture(topic);
  if (!job) throw new RigCommandError({ status: 409, message: NONE_YET });
  if (job.state === 'running') return IN_PROGRESS;
  if (job.state === 'succeeded') return toCaptureResult(job.result);
  // The words by which cameraStore.js knows it from the old way
  const reason = job.state === 'canceled' ? 'cancelled' : rigErrorText(job.error);
  throw new RigCommandError({ status: 500, message: `Capture failed: ${reason}` });
}

async function abort(topic) {
  const own = captures.get(topic);
  if (own) own.isAborted = true;
  const isSending = own?.isSending && own.url === getUrls().API_URL;
  const isCapturing = isSending || rigJobs.running(typeOf(topic)) !== undefined;
  try {
    // As before the button ends every exposure. But one that has begun after a capture of the app is
    // not the one the user saw.
    await start(`${topic}/abort-exposure`, { others: !isCapturing });
  } catch (error) {
    if (!isCapturing || error.code !== `${topic}.exposureOfOthers`) throw error;
  }
}

/** A capture with its picture, which is not shown anywhere else. */
async function captureWithPicture(topic, { quality, ...values }) {
  const { image } = await captureToTheEnd(topic, toCaptureBody(topic, values));
  const picture = await readRigPicture(image, { quality, maxDimension: GUIDE_IMAGE_SIZE });
  const bytes = new Uint8Array(await picture.arrayBuffer());
  return { Image: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')) };
}

/** The statistics of the last capture, and those of its stars as soon as they are known. */
async function readCaptureStatistics() {
  const job = await lastCapture('camera');
  const image = job?.result?.image ?? job?.progress?.image;
  if (!image) throw new RigCommandError({ status: 409, message: NONE_YET });
  const statistics = await readRig(`images/${image}/statistics`);
  const stars = job.result?.stars?.result;
  if (!stars) return statistics;
  return { ...statistics, Stars: stars.count, HFR: stars.hfr, HFRStDev: stars.hfrStDev };
}

// --- Settings ------------------------------------------------------------------

function setBinning(topic, { binning }) {
  const [x, y] = String(binning).split('x').map(Number);
  return put(`${topic}/binning`, { x, y: y ?? x });
}

// They are commands of their own here, the old way has them among the settings of the driver.
const SETTING_COMMANDS = {
  USBLimit: ['usb-limit', 'limit'],
  ReadoutModeForNormalImages: ['readout-mode/images', 'mode'],
  ReadoutModeForSnapImages: ['readout-mode/snapshots', 'mode'],
};

export const CAMERA_SETTINGS = [
  'BinAverageEnabled',
  'LowNoiseMode',
  'HighFullwellMode',
  'BadPixelCorrection',
  'BadPixelCorrectionThreshold',
  'LEDLights',
  'FanSpeed',
  'TargetDewHeaterStrength',
];

export function setCameraSetting(topic, { settingName, newValue }) {
  const command = SETTING_COMMANDS[settingName];
  return command && put(`${topic}/${command[0]}`, { [command[1]]: Number(newValue) });
}

export async function readCameraSettings(topic) {
  const [settings, { topics }] = await Promise.all([
    readRig(`${topic}/settings`),
    readRig('state'),
  ]);
  const names = Object.keys(SETTING_COMMANDS).filter((name) => name in (topics[topic] ?? {}));
  return { ...Object.fromEntries(names.map((name) => [name, topics[topic][name]])), ...settings };
}

const isTrue = (value) => String(value) === 'true';

export const cameraCommands = (topic) => ({
  capture: ({ solve, save, detectStars, targetName, ...values }) => {
    const body = toCaptureBody(topic, { ...values, solve, save, detectStars, targetName });
    return () => capture(topic, body);
  },
  'capture-solved': (values) => async () =>
    toCaptureResult(await captureToTheEnd(topic, toCaptureBody(topic, { ...values, solve: true }))),
  'capture-picture': (values) => () => captureWithPicture(topic, values),
  'capture-result': () => () => readCaptureResult(topic),
  'capture-statistics': () => readCaptureStatistics,
  'abort-exposure': () => () => abort(topic),
  cool: ({ cancel, temperature, minutes }) =>
    isTrue(cancel)
      ? post(`${topic}/stop-temperature-change`)
      : post(`${topic}/cool`, { temperature: Number(temperature), ...toMinutes(minutes) }),
  warm: ({ cancel, minutes }) =>
    isTrue(cancel)
      ? post(`${topic}/stop-temperature-change`)
      : post(`${topic}/warm`, toMinutes(minutes)),
  'dew-heater': ({ power }) => put(`${topic}/dew-heater`, { enabled: isTrue(power) }),
  'usb-limit': ({ limit }) => put(`${topic}/usb-limit`, { limit: Number(limit) }),
  'set-binning': (values) => setBinning(topic, values),
  'set-readout': ({ mode }) => put(`${topic}/readout-mode`, { mode: Number(mode) }),
  'set-readout/image': ({ mode }) => put(`${topic}/readout-mode/images`, { mode: Number(mode) }),
  'set-readout/snapshot': ({ mode }) =>
    put(`${topic}/readout-mode/snapshots`, { mode: Number(mode) }),
});

function toMinutes(minutes) {
  return Number.isFinite(Number(minutes ?? NaN)) ? { minutes: Number(minutes) } : {};
}

// --- Pictures ------------------------------------------------------------------

/** The picture NINA has shown last. Without one the plugin was started after it: the old way knows. */
const preparedId = () => liveState.delivered('images')?.prepared?.id;

/** For an image v3 does not know: the old way may, if it is in use at all. */
const notThere = () =>
  apiStore().worksWithoutNinaApi &&
  (async () => {
    throw new RigCommandError({ code: 'images.notFound', status: 404, message: 'no such image' });
  });

const withPrepared = (work) => () => {
  const id = preparedId();
  return id ? () => work(id) : notThere();
};

/** The entry of the list at a place, counted within its type if there is one. */
function entryAt(index, imageType) {
  const list = apiStore().imageHistoryInfo ?? [];
  const entry = (imageType ? list.filter(({ ImageType }) => ImageType === imageType) : list)[index];
  // The old way may have read the list.
  return entry?.fromV3 ? entry : undefined;
}

/** The longer side in pixels. The old way is given a part of the size of the camera. */
function toMaxDimension({ resize, scale }) {
  const { CameraWidth, CameraHeight } = apiStore().profileInfo?.FramingAssistantSettings ?? {};
  const size = Math.round(Math.max(CameraWidth, CameraHeight) * scale);
  return resize && scale < 1 && size >= SMALLEST_PICTURE ? size : undefined;
}

const toPicture = async (id, { quality, ...size }) => ({
  status: 200,
  data: await readRigPicture(id, { quality, maxDimension: toMaxDimension(size) }),
});

export const imageCommands = {
  list: () => async () => {
    const { images } = await readRig('images');
    const { isPINS } = apiStore();
    return images.map((image) => toHistoryEntry(image, isPINS, liveState.session));
  },
  delete: ({ id }) =>
    apiStore().imageHistoryInfo?.some(({ Id, fromV3 }) => fromV3 && Id === id)
      ? () => start(`images/${id}`, undefined, { method: 'DELETE', type: 'images.delete' })
      : notThere(),
  prefix: ({ index, prefix }) => {
    const entry = entryAt(index);
    return entry
      ? () => start(`images/${entry.Id}/prefix`, { prefix }, { type: 'images.prefix' })
      : notThere();
  },
  statistics: withPrepared((id) => readRig(`images/${id}/statistics`)),
  solve: withPrepared(async (id) => {
    const result = await finish(`images/${id}/solve`, {}, { type: 'images.solve' });
    return toPlateSolveResult({ state: 'succeeded', result });
  }),
};

/** The same for pictures. They are answered like by axios, { status, data }. */
export const pictureCommands = {
  prepared: (values) => withPrepared((id) => toPicture(id, values))(),
  saved: ({ index, ...values }) => {
    const entry = entryAt(index);
    return entry ? () => toPicture(entry.Id, values) : notThere();
  },
  livestack: ({ quality, ...values }) =>
    livestackPicture(values, (size) => ({ quality, maxDimension: toMaxDimension(size) })),
  thumbnail: ({ index, imageType }) => {
    const entry = entryAt(index, imageType);
    return entry
      ? async () => ({ status: 200, data: await readRigPicture(`${entry.Id}/thumbnail`) })
      : notThere();
  },
};
