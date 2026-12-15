// Which devices this app was asked to disconnect. NINA reports a device that was switched off on
// purpose and one that dropped out with the same DISCONNECTED event, so the requests leaving the
// app are what tells them apart. Noted where the requests are sent (simpleGetRequest), so every
// page that disconnects something counts, not only the equipment page.
import { slotForPath } from '@/utils/deviceSlots';

const DISCONNECT_URL = /\/equipment\/([a-z]+)\/disconnect$/;

// The built-in guider and its guide camera take each other along.
const TAKES_ALONG = {
  guiderAction: ['guideCameraAction'],
  guideCameraAction: ['guiderAction'],
};

// A device still connected this long after the request answered was not disconnected by it, so
// a later dropout is one again. Longer than the 15 s between two event history reads.
const STALE_AFTER_MS = 60000;

// apiAction -> time the request was answered, null while it runs
const intents = new Map();

/** Called with every GET the app sends; remembers the disconnects among them. */
export function noteEquipmentRequest(url, request) {
  const path = DISCONNECT_URL.exec(url)?.[1];
  const apiAction = path && slotForPath(path)?.apiAction;
  if (!apiAction) return;
  const actions = [apiAction, ...(TAKES_ALONG[apiAction] ?? [])];
  actions.forEach((action) => intents.set(action, null));
  const settled = () =>
    actions.forEach((action) => {
      if (intents.has(action)) intents.set(action, Date.now());
    });
  request.then(settled, settled);
}

/** The device is gone: true when this app asked for it. Forgets the intent. */
export function takeDisconnectIntent(apiAction) {
  return intents.delete(apiAction);
}

/** The device is connected: drops an intent that did not lead to a disconnect. */
export function expireDisconnectIntent(apiAction) {
  const settledAt = intents.get(apiAction);
  if (settledAt && Date.now() - settledAt > STALE_AFTER_MS) intents.delete(apiAction);
}

export function clearDisconnectIntents() {
  intents.clear();
}
