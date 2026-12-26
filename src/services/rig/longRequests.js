// Browsers open at most six connections to one address, and in the one-address mode everything goes
// to the plugin (CONTRACT.md, "The ninaAPI"). So only a few of the requests that take long may be
// under way at once: a stop must always find a free connection.
import axios from 'axios';

export const MAX_LONG_REQUESTS = 3;
const LONG_TIMEOUT_MS = 60000;

// Those that answer only when the work is done
const LONG_PATHS = [
  /\/equipment\/[a-z]+\/(?:connect|rescan)$/,
  /\/equipment\/guidecamera\/capture$/,
  // Waits for a calibration
  /\/equipment\/guider\/start$/,
  /\/(?:prepared-image|image\/[^/]+)\/solve$/,
  /\/mlastro\/(?:connect|reconnect)$/,
  /\/livestack\/rgb\/create$/,
];
const WAITING_PARAMS = ['waitForResult', 'waitToFinish'];
// Whatever moves or switches hardware is sent at once or not at all: nobody expects the mount to
// slew minutes after the tap, or a sequence to start after its stop.
const HARDWARE_PATH =
  /\/framing\/|\/v3\/sequence\/|\/equipment\/(?:mount|dome|rotator|focuser|filterwheel|flatdevice|switch|guider)\/(?!(?:connect|rescan)$)/;
const STOP_PATH = /\/(?:stop|abort|cancel)[a-z-]*$/;

let underWay = 0;
const waiting = [];

// Choosing a guide star waits for the next image.
const NATIVE_GUIDER = /\/internal-guider\/(?:select-star|stop[a-z-]*)$/;

const deviceOf = (path) =>
  NATIVE_GUIDER.test(path) ? 'guider' : (/\/equipment\/([a-z]+)\//.exec(path)?.[1] ?? null);

function isLong(path, query, { params, timeout }) {
  return (
    timeout >= LONG_TIMEOUT_MS ||
    LONG_PATHS.some((pattern) => pattern.test(path)) ||
    WAITING_PARAMS.some((name) => String(params?.[name] ?? query.get(name)) === 'true')
  );
}

async function start(send) {
  underWay++;
  try {
    return await send();
  } finally {
    underWay--;
    // Those that do not wait can have made it more than the limit.
    while (waiting.length && underWay < MAX_LONG_REQUESTS) waiting.shift().start();
  }
}

function enqueue(device, config, send) {
  return new Promise((resolve, reject) => {
    const { signal } = config;
    const entry = {
      device,
      start() {
        signal?.removeEventListener('abort', entry.leave);
        start(send).then(resolve, reject);
      },
      leave() {
        signal?.removeEventListener('abort', entry.leave);
        waiting.splice(waiting.indexOf(entry), 1);
        reject(new axios.CanceledError('canceled before it was sent', config));
      },
    };
    signal?.addEventListener('abort', entry.leave);
    waiting.push(entry);
  });
}

/**
 * Takes back what waits, e.g. when the rig is lost, or for one device when it is stopped: a capture
 * must not begin after its abort.
 * @param {string} [device] all of them without it
 */
export function dropWaiting(device) {
  waiting
    .filter((entry) => device === undefined || entry.device === device)
    .forEach((entry) => entry.leave());
}

/**
 * For a request interceptor: lets a long request wait for its turn, unless it moves hardware. The
 * time it waits does not count for its timeout, which starts with the adapter.
 */
export function limitLongRequest(config) {
  const [path, query] = config.url.split('?');
  const device = deviceOf(path);
  if (STOP_PATH.test(path)) {
    if (device) dropWaiting(device);
    return config;
  }
  if (!isLong(path, new URLSearchParams(query), config)) return config;
  const adapter = axios.getAdapter(config.adapter ?? axios.defaults.adapter, config);
  const mayWait = !HARDWARE_PATH.test(path);
  config.adapter = (sent) => {
    const send = () => adapter(sent);
    return !mayWait || underWay < MAX_LONG_REQUESTS ? start(send) : enqueue(device, sent, send);
  };
  return config;
}
