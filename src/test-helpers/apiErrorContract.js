// Calls every apiService method against a local server that fails every request, with the app's
// global axios interceptor installed, and reports which methods reject. Each method runs once per
// failure kind, because some map one kind to a value and reject on another (a JSON error body vs.
// an HTML page from an unknown route). Shared by
// src/services/__tests__/apiServiceErrorContract.test.js and scripts/dump-api-error-contract.mjs.
// Test-only code - never imported by application modules.
import http from 'node:http';
import { installBrowserGlobals, freshPinia } from './browserEnv.js';

// Methods that need arguments of a certain shape before they reach the network.
const ARGS = {
  getRawHistoryImage: [{}],
  getRawRegionStats: [{ kind: 'prepared' }, {}],
  removeLivestackCalibrationMaster: [{}],
  analyzeFits: [{}],
};

// Not probed, with the reason.
export const SKIPPED = {
  framingRotate: 'waits 3 s between its two requests',
};

const CALL_TIMEOUT_MS = 2000;

// How the server fails a request, one probe pass each.
const FAILURES = {
  jsonError(req, res) {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ Success: false, Error: 'contract probe', StatusCode: 500 }));
  },
  htmlNotFound(req, res) {
    res.writeHead(404, { 'content-type': 'text/html' });
    res.end('<html><body>Not Found</body></html>');
  },
  connectionReset(req) {
    req.socket.destroy();
  },
};

function listMethods(apiService) {
  const methods = [];
  for (const [name, value] of Object.entries(apiService)) {
    if (typeof value === 'function') methods.push([name, value.bind(apiService)]);
    else if (value && typeof value === 'object') {
      for (const [inner, fn] of Object.entries(value)) {
        if (typeof fn === 'function') methods.push([`${name}.${inner}`, fn.bind(value)]);
      }
    }
  }
  return methods;
}

/**
 * @returns {Promise<{ rejecting: string[], probed: number }>} sorted names of the methods that
 *   reject on at least one kind of failed request (nested namespaces as `namespace.method`)
 */
export async function probeApiServiceFailures() {
  installBrowserGlobals();
  const { setupErrorHandler } = await import('@/utils/errorHandler');
  const { default: apiService } = await import('@/services/apiService');
  const { useSettingsStore } = await import('@/store/settingsStore');
  const { apiStore } = await import('@/store/store');

  let fail = FAILURES.jsonError;
  const server = http.createServer((req, res) => {
    req.resume();
    fail(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  freshPinia();
  setupErrorHandler();
  const settings = useSettingsStore();
  settings.connection.ip = '127.0.0.1';
  settings.connection.port = port;
  apiStore().apiPort = port;

  // The methods log their failures; keep the test output readable.
  const quiet = ['log', 'info', 'warn', 'error', 'debug'];
  const saved = quiet.map((level) => console[level]);
  quiet.forEach((level) => (console[level] = () => {}));

  const rejecting = new Set();
  const methods = listMethods(apiService).filter(([name]) => !SKIPPED[name]);
  try {
    for (const [kind, failure] of Object.entries(FAILURES)) {
      fail = failure;
      for (const [name, fn] of methods) {
        let timer;
        const outcome = await Promise.race([
          Promise.resolve()
            .then(() => fn(...(ARGS[name] ?? [])))
            .then(
              () => 'resolves',
              () => 'rejects'
            ),
          new Promise((resolve) => (timer = setTimeout(() => resolve('timeout'), CALL_TIMEOUT_MS))),
        ]);
        clearTimeout(timer);
        if (outcome === 'timeout') {
          throw new Error(`${name} did not settle within ${CALL_TIMEOUT_MS} ms (${kind})`);
        }
        if (outcome === 'rejects') rejecting.add(name);
      }
    }
  } finally {
    quiet.forEach((level, i) => (console[level] = saved[i]));
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  return { rejecting: [...rejecting].sort(), probed: methods.length };
}
