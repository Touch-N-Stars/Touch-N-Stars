// The one owner of the connections to the rig: which there are, and when they open, close and
// come back. Nothing outside this folder imports ./legacy/ (ESLint).
//
// Who calls it: store.js on every pass of the polling (openEvents, openNotifications), when the
// polling ends (pause), when the rig is lost or another one is chosen (closeAll, pageSockets,
// reopen); App.vue after the background (resume) and for the dialogs.
//
// Each topic below is an adapter of the old way; stores and components know only the topic. Whether
// a rig speaks v3 is known only at runtime, so for what v3 can deliver the choice is made there,
// see "Topics that v3 can take over".
import { apiStore } from '@/store/store';
import { useDialogStore } from '@/store/dialogStore';
import { useMessageboxStore } from '@/store/messageboxStore';
import { useProgressStore } from '@/store/progressStore';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import rigClient from './rigClient';
import liveState, { rigConnectionMode } from './liveState';
// Registers itself with apiService
import './deviceCommands';
import { imageHistory } from './imageHistory';
import events from './legacy/websocketChannelSocket';
import mountControl from './legacy/websocketMountControl';
import tppa from './legacy/websocketTppa';
import nativeGuider from './legacy/websocketNativeGuider';
import notifications from './legacy/signalRNotificationService';
import progress from './legacy/signalRprogressService';
import dialogs from './legacy/signalRDialogService';
import messageboxes from './legacy/signalRMessageboxesService';

export { events, mountControl, tppa, nativeGuider, progress, dialogs, messageboxes };

// --- Topics that v3 can take over ----------------------------------------------
//
// They have exactly one source at a time, liveState.sourceOf(). The old connections of a topic are
// open only while it is 'old' and somebody has asked for the topic. The sequence, the autofocus and
// the flats have none: their stores ask sourceOf() before they poll.

const replaceable = {
  dialogs: {
    isWanted: false,
    source: 'old',
    open: openOldDialogs,
    close: closeOldDialogs,
    isActive: () =>
      apiStore().isPINS
        ? dialogs.isActive() && messageboxes.isActive()
        : useDialogStore().isPolling,
  },
  messages: {
    isWanted: false,
    source: 'old',
    open: openOldNotifications,
    close: () => notifications.disconnect(),
    // Asked for in every pass anyway
    isActive: () => true,
  },
  progress: {
    isWanted: false,
    source: 'old',
    open: openOldProgress,
    close: () => progress.disconnect(),
    isActive: () => progress.isActive(),
  },
  // Not a connection of its own: the new images come through `events`.
  images: {
    isWanted: false,
    source: 'old',
    open: openOldImages,
    close: () => {},
    isActive: () => true,
  },
};

/** Opens and closes the old connections after a source has changed. Called by liveState.js too. */
export function settleSources() {
  for (const [name, topic] of Object.entries(replaceable)) {
    const source = liveState.sourceOf(name);
    if (source === topic.source) continue;
    topic.source = source;
    if (source === 'v3') topic.close();
    else if (source === 'old' && topic.isWanted) topic.open();
  }
}

/**
 * A hub that was closed by v3 while it was still opening stays closed when it is asked for again in
 * that moment, see connect() in signalRServiceFactory.js.
 */
function reopenLost() {
  if (rigConnectionMode() !== 'v3' || !apiStore().isBackendReachable || isAppBackgrounded.value) {
    return;
  }
  for (const topic of Object.values(replaceable)) {
    if (topic.isWanted && topic.source === 'old' && !topic.isActive()) topic.open();
  }
}

async function want(name) {
  replaceable[name].isWanted = true;
  if (liveState.sourceOf(name) === 'old') await replaceable[name].open();
}

async function openOldDialogs() {
  const dialogStore = useDialogStore();
  const messageboxStore = useMessageboxStore();
  // The hub has other ids for the same boxes.
  messageboxStore.dropV3();
  if (apiStore().isPINS) {
    dialogStore.stopPolling();
    await dialogStore.initializeDialogSignalR();
    // Meanwhile v3 can have taken over.
    if (liveState.sourceOf('dialogs') !== 'old') return;
    await messageboxStore.initializeMessageboxSignalR();
  } else {
    dialogStore.startPolling();
  }
}

// Both ways: PINS can have been taken for NINA at first.
function closeOldDialogs() {
  useDialogStore().stopPolling();
  useDialogStore().disconnectDialogSignalR();
  useMessageboxStore().disconnectMessageboxSignalR();
}

function openOldNotifications() {
  // On NINA the plugin has no such hub.
  if (!apiStore().isPINS || notifications.isSignalRConnected()) return;
  // Not awaited: the hub retries on its own and connect() can stay pending meanwhile.
  notifications.connect().catch(() => {});
}

function openOldImages() {
  imageHistory.forget();
  return apiStore().loadImageHistory();
}

function openOldProgress() {
  if (progress.isSignalRConnected()) return;
  useProgressStore().dropV3();
  progress.connect().catch((err) => {
    console.error('[rigConnections] Failed to connect to the progress hub:', err);
  });
}

// --- Called on every pass, open only what is not open yet ----------------------

/**
 * @param {(message: object) => void} onEvent
 * @returns {Promise<boolean>} true when the socket is new, so what came before it has to be loaded
 */
export async function openEvents(onEvent) {
  // Not awaited: the polling goes on whatever becomes of it.
  rigClient.connect();
  // The developer switch can have been changed.
  settleSources();
  reopenLost();

  if (events.isWebSocketConnected()) {
    apiStore().isWebSocketConnected = true;
    // Socket looks connected: verify it isn't a silent zombie.
    events.checkStaleness();
    return false;
  }
  events.setMessageCallback(onEvent);
  // Before connecting: when this attempt times out, the socket opens later on its own and
  // subscribes to what is registered by then.
  events.subscribe('IMAGE-SAVE');
  await events.connect();
  return true;
}

/** PINS only. */
export function openNotifications(onNotification) {
  notifications.setNotificationCallback((notification) => {
    liveState.noteShown(notification);
    onNotification(notification);
  });
  want('messages');
}

export function openProgress() {
  want('progress');
}

/** The list of saved images, after the socket for new ones has opened. */
export const openImages = () => want('images');

/** Without v3 dialogs come through hubs on PINS and are polled on NINA. */
export const openDialogs = () => want('dialogs');

export async function closeDialogs() {
  replaceable.dialogs.isWanted = false;
  if (apiStore().isPINS) {
    await useDialogStore().disconnectDialogSignalR();
    await useMessageboxStore().disconnectMessageboxSignalR();
  } else {
    useDialogStore().stopPolling();
  }
}

// --- Background, lost rig, other rig -------------------------------------------

/** The polling ends (background, other rig). The other connections stay until closeAll(). */
export function pause({ wasPolling }) {
  // Also without a running poller: the first cycle after a start or resume runs before it.
  rigClient.disconnect();
  if (!wasPolling) return;
  events.disconnect();
  notifications.disconnect();
}

/**
 * Back from the background: the OS may have cut every socket without telling, and a dead one can
 * still look open.
 */
export function resume() {
  // These two are opened again by the next pass of the polling.
  events.disconnect();
  // Armed again: a browser reports the close later, and that starts the redialing even if the next
  // pass fails before it gets to openEvents().
  events.shouldReconnect = true;
  rigClient.disconnect();

  // These redial on their own: drop the pause built up in the background and dial now. No-op for
  // one that was closed on purpose.
  tppa.resumeAfterBackground();
  mountControl.resumeAfterBackground();
  nativeGuider.resumeAfterBackground();
}

/**
 * The rig is lost or another one is chosen. Closes unconditionally: asking for "connected" would
 * skip one that is just reconnecting and leave it dialing the previous rig. The feed of the native
 * guider follows the guider's state instead, which is reset together with this call.
 */
export function closeAll() {
  for (const topic of Object.values(replaceable)) topic.isWanted = false;
  events.disconnect();
  mountControl.disconnect();
  tppa.disconnect();
  rigClient.disconnect();
  notifications.disconnect();
  progress.disconnect();
  dialogs.disconnect();
  messageboxes.disconnect();
  useMessageboxStore().dropV3();
}

/** The sockets that pages have in use. Ask before closeAll(), hand them to reopen() afterwards. */
export const pageSockets = () => [mountControl, tppa].filter((socket) => socket.shouldReconnect);

/** Before the new rig has answered this only arms them: they dial once its port is known. */
export const reopen = (sockets) =>
  sockets.forEach((socket) => {
    socket.connect().catch(() => {});
  });
