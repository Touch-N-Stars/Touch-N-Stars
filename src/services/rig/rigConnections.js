// The one owner of the connections to the rig: which there are, and when they open, close and
// come back. Nothing outside this folder imports ./legacy/ (ESLint).
//
// Who calls it: store.js on every pass of the polling (askRig, openEvents, openNotifications), when the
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
import { getUrls, isNinaApiForwarded, rawHttp } from '@/services/api/core';
import rigClient, { knowsContract } from './rigClient';
import liveState, { rigConnectionMode } from './liveState';
// Registers itself with apiService
import './deviceCommands';
import { imageHistory } from './imageHistory';
import events from './legacy/websocketChannelSocket';
import { livestackTopic as livestack } from './livestackOverV3';
import { dropWaiting } from './longRequests';
import mountControl from './mountSteering';
import { rigInfo } from './rigInfo';
import tppa from './tppaConnection';
import nativeGuider from './legacy/websocketNativeGuider';
import notifications from './legacy/signalRNotificationService';
import progress from './legacy/signalRprogressService';
import dialogs from './legacy/signalRDialogService';
import messageboxes from './legacy/signalRMessageboxesService';

export { events, livestack, mountControl, tppa, nativeGuider, progress, dialogs, messageboxes };

// --- What the rig can do, and the way to the ninaAPI ----------------------------

const INFO_TIMEOUT_MS = 5000;
export const ASK_AGAIN_MS = 10000;
// The question of this connection, null before it is asked:
// { mode, hasAnswered, askAgainAt, later: the answer to a repeated question, not in use yet }
let asked = null;
// Whether the plugin forwards to the ninaAPI for the requests and sockets of this connection
let isForwarded = null;

/**
 * Called in every pass of the polling before anything is asked from the ninaAPI, because the answer
 * decides on the way there. Asks once per connection, and again after the mode was changed. A failing
 * plugin has not said what it can: the old way is used so that the app works, and it is asked again
 * beside the polling. That answer counts from the next pass on.
 * @returns {Promise<boolean>} false if the rig did not answer: it has to be asked again
 */
export function askRig(timeout = INFO_TIMEOUT_MS) {
  const mode = rigConnectionMode();
  if (asked?.mode !== mode) {
    const question = { mode };
    asked = question;
    question.hasAnswered = readInfo(mode, timeout).then((answer) => decide(question, answer));
  } else if (asked.later) {
    decide(asked, asked.later);
  } else if (Date.now() >= asked.askAgainAt) {
    askOnceMore(asked, timeout);
  }
  return asked.hasAnswered;
}

async function askOnceMore(question, timeout) {
  question.askAgainAt = Infinity;
  const answer = await readInfo(question.mode, timeout);
  if (answer?.isCertain) question.later = answer;
  else question.askAgainAt = Date.now() + ASK_AGAIN_MS;
}

/** @returns {Promise<object | null>} { capabilities, host, isCertain }, null without any answer */
async function readInfo(mode, timeout) {
  if (mode !== 'v3') return { capabilities: null, isCertain: true };
  try {
    const { data } = await rawHttp.get(`${getUrls().API_URL}v3/info`, { timeout });
    const { capabilities = {}, host = null } = knowsContract(data) ? data : {};
    return { capabilities, host, isCertain: true };
  } catch (error) {
    const status = error.response?.status;
    // Below 500 the plugin does not have it.
    return status ? { capabilities: {}, isCertain: status < 500 } : null;
  }
}

function decide(question, answer) {
  // Another rig or another mode meanwhile
  if (asked !== question) return false;
  if (!answer) {
    asked = null;
    return false;
  }
  question.later = null;
  question.askAgainAt = answer.isCertain ? Infinity : Date.now() + ASK_AGAIN_MS;
  rigInfo.capabilities = answer.capabilities;
  rigInfo.host = answer.host ?? null;
  const wasForwarded = isForwarded;
  isForwarded = isNinaApiForwarded();
  if (wasForwarded !== null && wasForwarded !== isForwarded) leaveFormerWay();
  return true;
}

/**
 * The same rig is reached another way. Only the sockets change: requests under way deliver their
 * answer, because it can be the end of a slew somebody waits for. What the polling had asked for does
 * not win over v3, see setInfoIfChanged() in store.js.
 */
function leaveFormerWay() {
  // Opened again by the next step of this pass
  events.disconnect();
  if (tppa.isWanted) tppa.resumeAfterBackground();
}

function forgetRig() {
  asked = null;
  isForwarded = null;
  rigInfo.capabilities = null;
  rigInfo.host = null;
  isAlone = false;
}

// How long one pass of the polling waits for the first state
const FIRST_STATE_MS = 3000;
// Whether v3 delivers everything, as openEvents() has found it last
let isAlone = false;

/**
 * Who delivers the live state, asked in every pass after askRig(). With 'v3' nothing at all is asked
 * from the ninaAPI, which need not be installed then.
 * @returns {Promise<'v3' | 'old' | 'pending'>} 'pending' while the rig has not said it yet
 */
export async function whoDelivers() {
  if (rigConnectionMode() !== 'v3') return 'old';
  rigClient.connect();
  // The jobs are there in every state. They stay known during a short outage: the state is read then.
  await liveState.untilAnswered(FIRST_STATE_MS);
  return liveState.sourceOf('jobs');
}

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
  tppa: {
    source: 'old',
    // The pages connect it, so it knows itself whether it is wanted.
    decidesItself: true,
    open: () => tppa.useOld(),
    close: () => tppa.useV3(),
    isActive: () => true,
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
    else if (source === 'old' && (topic.isWanted || topic.decidesItself)) topic.open();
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
 * @returns {Promise<boolean>} true when the socket is new, so what came before it has to be loaded;
 *   also when v3 has just taken over
 */
export async function openEvents(onEvent) {
  // Not awaited: the polling goes on whatever becomes of it.
  rigClient.connect();
  // The developer switch can have been changed.
  settleSources();
  mountControl.settle();
  reopenLost();

  const wasAlone = isAlone;
  isAlone = liveState.sourceOf('jobs') === 'v3';
  if (isAlone) {
    if (!wasAlone) events.disconnect();
    // In every pass: the close can be reported late.
    apiStore().isWebSocketConnected = true;
    return !wasAlone;
  }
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
  // Nothing may start on its own while nobody looks.
  dropWaiting();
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
  // pass fails before it gets to openEvents(). Not needed where v3 delivers.
  events.shouldReconnect = !isAlone;
  rigClient.disconnect();

  // These redial on their own: drop the pause built up in the background and dial now. No-op for
  // one that was closed on purpose.
  if (isTppaInUse()) tppa.resumeAfterBackground();
  mountControl.resumeAfterBackground();
  nativeGuider.resumeAfterBackground();
}

/**
 * The rig is lost or another one is chosen. Closes unconditionally: asking for "connected" would
 * skip one that is just reconnecting and leave it dialing the previous rig. The feed of the native
 * guider follows the guider's state instead, which is reset together with this call.
 */
export function closeAll() {
  forgetRig();
  // Not for the next rig, nor for this one when it comes back
  dropWaiting();
  for (const topic of Object.values(replaceable)) topic.isWanted = false;
  events.disconnect();
  mountControl.close();
  tppa.disconnect();
  rigClient.disconnect();
  notifications.disconnect();
  progress.disconnect();
  dialogs.disconnect();
  messageboxes.disconnect();
  useMessageboxStore().dropV3();
}

/** The old way also opens TPPA when no page has used it (FEHLERLISTE.md no. 53). */
const isTppaInUse = () => (rigConnectionMode() === 'v3' ? tppa.isWanted : tppa.shouldReconnect);

/** The sockets that pages have in use. Ask before closeAll(), hand them to reopen() afterwards. */
export const pageSockets = () => [
  ...(mountControl.shouldReconnect ? [mountControl] : []),
  ...(isTppaInUse() ? [tppa] : []),
];

/** Before the new rig has answered this only arms them: they dial once its port is known. */
export const reopen = (sockets) =>
  sockets.forEach((socket) => {
    socket.connect().catch(() => {});
  });
