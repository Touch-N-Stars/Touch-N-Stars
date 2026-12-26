// Commands to the plugin's v3 contract (docs/rebuild/CONTRACT.md, "Commands and jobs"). Unlike the
// methods of apiService they throw on failure. What a command changes arrives as an event, not with
// its answer.
import { rawHttp, getUrls } from '@/services/api/core';
import liveState from './liveState';

// Longer than the plugin itself waits for NINA, so its answer is not missed.
const TIMEOUT_MS = 15000;
// One picture is rendered after the other, and a full one takes a Raspberry Pi some seconds. The
// plugin itself gives up after a minute.
const PICTURE_TIMEOUT_MS = 90000;
// The pauses before the second and the third attempt
const REPEAT_PAUSES_MS = [500, 1500];
// Afterwards the user no longer expects anything to happen.
export const REPEAT_WITHIN_MS = 5000;

/** A command that was refused, failed or got no answer. */
export class RigCommandError extends Error {
  name = 'RigCommandError';

  /**
   * @param {object} failure
   * @param {string} [failure.code] stable code of the contract, null without an answer of the plugin
   * @param {number} [failure.status] HTTP status, null without any answer
   * @param {string} failure.message for logs only
   * @param {boolean} [failure.isObsolete] the rig or its session is no longer the one it was sent
   *   to: nothing may follow from it
   * @param {boolean} [failure.isAborted] the app itself gave the request up, e.g. because of a resume
   * @param {boolean} [failure.isCanceled] it had started and was canceled, by whomever
   */
  constructor({
    code = null,
    status = null,
    message,
    isObsolete = false,
    isAborted = false,
    isCanceled = false,
  }) {
    super(message);
    Object.assign(this, { code, status, isObsolete, isAborted, isCanceled });
  }
}

const currentRig = () => ({ url: getUrls().API_URL, session: liveState.session });

function isOtherRig(rig, repeat) {
  const { url, session } = currentRig();
  if (url !== rig.url) return true;
  if (session === rig.session) return false;
  // Not known right after a resume, or any more once the mode was changed. Only a repetition must be
  // sure that it is the same one.
  return repeat || (rig.session !== null && session !== null);
}

function toError(error, isObsolete) {
  const { status, data: refusal } = error?.response ?? {};
  return new RigCommandError({
    code: refusal?.code,
    status,
    message: refusal?.message ?? error?.message ?? 'the rig has changed',
    isObsolete,
    isAborted: error?.code === 'ERR_CANCELED',
  });
}

/**
 * Reads something that is not in the state.
 * @param {string} path below /api/v3/
 * @throws {RigCommandError}
 */
export async function readRig(path, { timeout = TIMEOUT_MS } = {}) {
  const { API_URL } = getUrls();
  const isObsolete = () => API_URL !== getUrls().API_URL;
  const { data } = await rawHttp
    .request({ method: 'GET', url: `${API_URL}v3/${path}`, timeout })
    .catch((error) => Promise.reject(toError(error, isObsolete())));
  if (isObsolete()) throw toError(null, true);
  return data;
}

/**
 * Reads a picture.
 * @param {string} path below the folder, its id
 * @param {{ maxDimension?: number, quality?: number }} [params]
 * @param {string} [folder] below /api/v3/
 * @returns {Promise<Blob>}
 * @throws {RigCommandError}
 */
export async function readRigPicture(path, params = {}, folder = 'images') {
  const { API_URL } = getUrls();
  const { data } = await rawHttp
    .request({
      method: 'GET',
      url: `${API_URL}v3/${folder}/${path}`,
      params,
      responseType: 'blob',
      timeout: PICTURE_TIMEOUT_MS,
    })
    .catch(async (error) => {
      // The refusal comes as a blob as well.
      const refusal = await error.response?.data?.text?.().then(JSON.parse, () => null);
      if (refusal) error.response.data = refusal;
      throw toError(error, API_URL !== getUrls().API_URL);
    });
  if (API_URL !== getUrls().API_URL) throw toError(null, true);
  return data;
}

// Not crypto.randomUUID(): the app is served over http, where browsers do not offer it.
const newRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) =>
    part.toString(16).padStart(8, '0')
  ).join('');

/**
 * @param {string} path below /api/v3/
 * @param {object} [body] without the requestId; a DELETE has none
 * @param {object} [options]
 * @param {string} [options.method]
 * @param {boolean} [options.repeat] Tries again for a few seconds when there was no answer, with the
 *   same requestId, so the plugin executes it once. It forgets the requestIds when it restarts, so
 *   a command that moves or switches hardware may ask for this only if it means nothing to the next
 *   session, like the answer to a dialog. All others, such as a slew, are never repeated.
 * @param {number} [options.timeout] ms, for what the contract says takes longer
 * @returns {Promise<object>} the result
 * @throws {RigCommandError}
 */
export async function sendCommand(
  path,
  body = {},
  { method = 'POST', repeat = false, timeout = TIMEOUT_MS } = {}
) {
  const rig = currentRig();
  const url = `${rig.url}v3/${path}`;
  const data = method === 'DELETE' ? undefined : { ...body, requestId: newRequestId() };
  const startedAt = Date.now();

  for (let attempt = 0; ; attempt++) {
    const { answer, error } = await rawHttp
      .request({ method, url, data, timeout })
      .then((response) => ({ answer: response.data }))
      .catch((error) => ({ error }));

    const isObsolete = isOtherRig(rig, repeat);
    if (!error && !isObsolete) return answer;

    const pause = REPEAT_PAUSES_MS[attempt];
    const mayRepeat =
      repeat &&
      !isObsolete &&
      !error.response &&
      // The app itself gave it up, e.g. because of a resume
      error.code !== 'ERR_CANCELED' &&
      pause !== undefined;
    if (mayRepeat) {
      await new Promise((resolve) => setTimeout(resolve, pause));
      // Asked after the pause: the device can have been asleep meanwhile.
      if (!isOtherRig(rig, repeat) && Date.now() - startedAt <= REPEAT_WITHIN_MS) continue;
    }

    throw toError(error, isOtherRig(rig, repeat));
  }
}
