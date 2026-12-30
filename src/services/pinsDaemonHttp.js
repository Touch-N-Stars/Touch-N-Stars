// HTTP client for the PINS daemon (port 8000).
//
// The global axios interceptors (utils/errorHandler.js) resolve every failed request into a
// mock { Success: false, StatusCode } response. For the daemon that hid every failure: a
// refused save looked like a success, a lost job like a running one, and the error branches
// of the PINS screens (404, 409, 502, retries) never ran. This instance rejects instead, so
// callers see the real status and the daemon's `detail`. It still writes the failure into the
// structured log, which ends up in the user's log bundle.
import axios from 'axios';
import { createStructuredLog } from '@/utils/logger';
import { getHttpAbortSignal } from '@/utils/httpLifecycle';

/**
 * The daemon is FastAPI: `detail` is a string for its own errors and a list of
 * `{ msg }` objects for rejected payloads (422).
 *
 * @param {unknown} data - response body of a failed request
 * @returns {string} readable reason, or '' when the body carries none
 */
export function daemonErrorDetail(data) {
  const detail = data && typeof data === 'object' ? data.detail : null;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((entry) => (typeof entry === 'string' ? entry : entry?.msg))
      .filter(Boolean)
      .join('; ');
  }
  return '';
}

/** True for a request the app aborted itself (app resume), which is no daemon failure. */
export function isCanceledRequest(error) {
  return error?.code === 'ERR_CANCELED' || axios.isCancel(error);
}

/**
 * True when a network change request got no answer at all (timeout, dropped connection).
 * The rig may have switched anyway - its Wi-Fi going away is exactly what cuts the answer -
 * so the caller looks for the rig instead of reporting a failure.
 */
export function networkRequestUnanswered(error) {
  return Boolean(error) && !error.response && !isCanceledRequest(error);
}

function logFailure(error) {
  const config = error?.config || {};
  const status = error?.response?.status;
  const startTime = config.metadata?.startTime;
  createStructuredLog('ERROR', status ? 'HTTP' : 'NETWORK', {
    method: config.method?.toUpperCase() || 'REQUEST',
    url: config.url || 'unknown',
    status: status || 0,
    message: error.message,
    duration: startTime ? Math.round(performance.now() - startTime) : null,
    extra: {
      errorCode: error.code,
      timeout: config.timeout,
    },
  });
}

export const pinsDaemonHttp = axios.create();

pinsDaemonHttp.interceptors.request.use((config) => {
  config.metadata = { startTime: performance.now() };
  if (!config.signal) {
    config.signal = getHttpAbortSignal();
  }
  return config;
});

pinsDaemonHttp.interceptors.response.use(
  (response) => response,
  (error) => {
    if (isCanceledRequest(error)) {
      return Promise.reject(error);
    }
    const status = error?.response?.status;
    const detail = daemonErrorDetail(error?.response?.data);
    // Most screens show error.message: give them the daemon's reason, not axios' generic text.
    if (status && error instanceof Error) {
      error.message = detail ? `${detail} (HTTP ${status})` : `HTTP ${status}`;
    }
    logFailure(error);
    return Promise.reject(error);
  }
);
