// Tells mountSocket.js when this app sends the mount somewhere. No imports, because core.js needs it.

// The end of the night parks the mount as well.
const MOVE_PATH =
  /\/(?:equipment|v3)\/mount\/(?:slew|park|home|flip|move-axis)$|\/framing\/slew$|\/api\/(?:secure-observatory|v3\/tppa\/start)$/;

let listener = null;

/** @param {() => void} callback */
export function onMountMove(callback) {
  listener = callback;
}

/** For the request interceptors, called with every request before it is sent. */
export function noteMountMove({ method, url = '' }) {
  const [path] = url.split('?');
  if (!MOVE_PATH.test(path)) return;
  // Asking for its state has the same address.
  if (path.endsWith('/secure-observatory') && method?.toLowerCase() !== 'post') return;
  listener?.();
}
