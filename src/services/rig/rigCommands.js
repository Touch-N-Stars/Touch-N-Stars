// Commands to the plugin's v3 contract (docs/rebuild/CONTRACT.md, "Commands and jobs"). Unlike the
// methods of apiService they throw on failure. What a command changes arrives as an event, not with
// its answer.
import { rawHttp, getUrls } from '@/services/api/core';
import liveState from './liveState';

// Longer than the plugin itself waits for NINA, so its answer is not missed.
const TIMEOUT_MS = 15000;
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
   */
  constructor({ code = null, status = null, message, isObsolete = false }) {
    super(message);
    Object.assign(this, { code, status, isObsolete });
  }
}

const currentRig = () => `${getUrls().API_URL} ${liveState.session}`;

// Not crypto.randomUUID(): the app is served over http, where browsers do not offer it.
const newRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) =>
    part.toString(16).padStart(8, '0')
  ).join('');

/**
 * @param {string} path below /api/v3/
 * @param {object} [body] without the requestId
 * @param {object} [options]
 * @param {string} [options.method]
 * @param {boolean} [options.repeat] Tries again for a few seconds when there was no answer, with the
 *   same requestId, so the plugin executes it once. It forgets the requestIds when it restarts, so
 *   a command that moves or switches hardware may ask for this only if it means nothing to the next
 *   session, like the answer to a dialog. All others, such as a slew, are never repeated.
 * @returns {Promise<object>} the result
 * @throws {RigCommandError}
 */
export async function sendCommand(path, body = {}, { method = 'POST', repeat = false } = {}) {
  const rig = currentRig();
  const url = `${getUrls().API_URL}v3/${path}`;
  const data = { ...body, requestId: newRequestId() };
  const startedAt = Date.now();

  for (let attempt = 0; ; attempt++) {
    const { answer, error } = await rawHttp
      .request({ method, url, data, timeout: TIMEOUT_MS })
      .then((response) => ({ answer: response.data }))
      .catch((error) => ({ error }));

    const isObsolete = rig !== currentRig();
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
      if (rig === currentRig() && Date.now() - startedAt <= REPEAT_WITHIN_MS) continue;
    }

    const { status, data: refusal } = error?.response ?? {};
    throw new RigCommandError({
      code: refusal?.code,
      status,
      message: refusal?.message ?? error?.message ?? 'the rig has changed',
      isObsolete: rig !== currentRig(),
    });
  }
}
