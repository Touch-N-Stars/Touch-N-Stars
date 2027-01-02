// Sends the commands of the v3 contract (docs/rebuild/CONTRACT.md, "Commands and jobs") for the
// methods of apiService and gives the callers what they know from the old way:
// { Success, StatusCode, Response, Error }. Which commands there are is in deviceCommands.js,
// cameraCommands.js and areaCommands.js.
import { getUrls } from '@/services/api/core';
import { showToast } from '@/utils/errorHandler';
import { createStructuredLog } from '@/utils/logger';
import { rigErrorText } from './errorTexts';
import { RigCommandError, sendCommand } from './rigCommands';
import rigJobs from './rigJobs';

// The last commands of the app whose job is not known, by its type: { url, request, isLost }. Either
// there is no answer yet, or it was lost and the command may be carried out all the same.
const starts = new Map();
// Ids of the jobs this app has canceled. They can go on for a while.
const canceled = new Set();
// Longer than any answer takes
const ANSWER_MS = 30000;

const typeOf = (path) => path.replace('/', '.');
const isLost = ({ status, isObsolete }) => !status && !isObsolete;

/**
 * Sends a command, once. Resolves to the answer, { jobId } if it goes on as a job.
 * @param {string} path below /api/v3/
 * @param {object} [body]
 * @param {object} [options] those of sendCommand() and `type`, that of the job if it is not named
 *   like the address
 */
export function start(path, body, { type = typeOf(path), ...options } = {}) {
  const request = sendCommand(path, body, options);
  const begun = { url: getUrls().API_URL, request, isLost: false };
  starts.set(type, begun);
  const forget = () => starts.get(type) === begun && starts.delete(type);
  request.then(
    (answer) => {
      forget();
      if (answer?.jobId) rigJobs.started(type, answer.jobId);
    },
    (error) => {
      if (isLost(error)) begun.isLost = true;
      else forget();
    }
  );
  return request;
}

/** Sends a command and waits until its job has ended. Resolves to the result of the job. */
export async function finish(path, body, options = {}) {
  const { jobId } = await start(path, body, options);
  return rigJobs.follow(options.type ?? typeOf(path), jobId);
}

export const post = (path, body) => () => start(path, body);
export const put = (path, body) => () => start(path, body, { method: 'PUT' });

/** Whether a command of this type is under way whose job is not known. */
export const isStarting = (type) => starts.has(type);
export const wasCanceled = (id) => canceled.has(id);

/**
 * The job of a type that is to be canceled, from whoever knows it first: the topic, or the answer to
 * its start, which can hang while the job runs.
 */
async function findJob(type, lostMs) {
  const id = rigJobs.running(type);
  const begun = starts.get(type);
  const { API_URL } = getUrls();
  if (id || begun?.url !== API_URL) return id;
  const answered = begun.request.then(
    ({ jobId }) => jobId,
    (error) => (isLost(error) ? rigJobs.appears(type, lostMs) : undefined)
  );
  const found = await Promise.race([rigJobs.appears(type, ANSWER_MS), answered]);
  if (API_URL === getUrls().API_URL) return found;
  throw new RigCommandError({ message: 'another rig was chosen', isObsolete: true });
}

/** @returns {Promise<boolean>} false if there is nothing to cancel */
export async function cancel(type, lostMs = 0) {
  const id = await findJob(type, lostMs);
  if (!id) return false;
  await cancelJob(id);
  return true;
}

export async function cancelJob(id) {
  canceled.add(id);
  try {
    await sendCommand(`jobs/${encodeURIComponent(id)}`, undefined, { method: 'DELETE' });
  } catch (error) {
    // Over long ago
    if (error.status !== 404) throw error;
  }
}

// --- The answers of the old way ------------------------------------------------

const REQUEST_CANCELED = 499;

function toFailure(error) {
  const { code, status, message } = error;
  const failure = { Success: false, Type: 'API', Response: '' };
  // Nothing is known about it, or somebody wanted it: no failure of the device. isBackendRefusal()
  // knows this status from the requests the app gives up itself.
  if (error.isObsolete || error.isAborted || error.isCanceled) {
    return { ...failure, StatusCode: REQUEST_CANCELED, Error: message };
  }
  // The wording of failedRequestData(), by which deviceConnection.js knows it
  if (!code && !status) {
    return { ...failure, StatusCode: 500, Error: `Connection failed: ${message}` };
  }
  return {
    ...failure,
    ErrorCode: code,
    StatusCode: status ?? (code?.endsWith('.connectFailed') ? 400 : 500),
    Error: rigErrorText({ code: code ?? undefined, message }),
  };
}

/** Logs a failure, and shows those the interceptor of the old way shows, see errorHandler.js. */
function report(name, { StatusCode, Error }, { code, message }, config) {
  createStructuredLog('ERROR', 'API', {
    method: 'V3',
    url: name,
    status: StatusCode,
    message,
    extra: { serverErrorCode: code },
  });
  if (![400, 501].includes(StatusCode) || config?.suppressErrorToast) return;
  showToast({
    type: 'info',
    title: `API Status ${StatusCode}`,
    message: Error,
    cacheKey: `API_${StatusCode}_${name}_${Error}`,
  });
}

/** Carries `work` out and turns its result or its error into an answer of the old way. */
export async function answer(name, work, config) {
  try {
    const Response = (await work()) ?? '';
    return { Success: true, StatusCode: 200, Response, Error: '', Type: 'API' };
  } catch (error) {
    // E.g. PowerBlocked, which the callers know
    if (!(error instanceof RigCommandError)) throw error;
    const failure = toFailure(error);
    if (failure.StatusCode !== REQUEST_CANCELED) report(name, failure, error, config);
    return failure;
  }
}

/** The same for a picture, which the callers know as the answer of axios. */
export async function answerPicture(name, load) {
  const result = await answer(name, load);
  return result.Success ? result.Response : { status: result.StatusCode, data: result };
}
