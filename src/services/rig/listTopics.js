// The topics of the v3 contract that are no device: lists, and what the rig is working on. How each
// gets into its stores. Only liveState.js calls this.
import { toRaw } from 'vue';
import { apiStore } from '@/store/store';
import { useDialogStore } from '@/store/dialogStore';
import { useMessageboxStore } from '@/store/messageboxStore';
import { useProgressStore } from '@/store/progressStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useStorageStore } from '@/store/storageStore';
import { useAutofocusStore } from '@/store/autofocusStore';
import { useFlatassistantStore } from '@/store/flatassistantStore';
import { imageHistory } from './imageHistory';
import { livestackTopic } from './livestackOverV3';
import rigJobs from './rigJobs';
import tppaOverV3 from './tppaOverV3';
import {
  DIALOG_TYPES,
  toAutofocusInfo,
  toAutofocusRun,
  toDialog,
  toMessageBox,
  toNotification,
  toProgress,
} from './oldShapes';

// After a long gap only the newest ones are worth interrupting the user.
const MAX_POPUPS = 3;
// As many as the plugin keeps
const MAX_NOTED = 50;
// The buttons say that the sequence runs or has stopped before NINA does. How long that may be wrong,
// as long as it takes the polling to notice
const BUTTON_AHEAD_MS = 5000;

const messageKey = (time, text) => `${new Date(time).getTime()} ${text}`;

const newestId = (messages) => Math.max(0, ...messages.map(({ id }) => id));

/** Decides which messages pop up: every one once, and none from before the app was there. */
export class MessagePopups {
  // The session the last seen id belongs to. Outlives outages and the background on purpose.
  #session = null;
  // null while a new session could not be read: its first list counts as seen then
  #lastId = 0;
  // What the hub of PINS has shown while v3 was away; v3 lists it again.
  #shownByHub = [];

  noteShown({ timestamp, message }) {
    this.#shownByHub = [...this.#shownByHub, messageKey(timestamp, message)].slice(-MAX_NOTED);
  }

  /**
   * With every complete state. What the first one of a session contains counts as seen.
   * @param {string} session
   * @param {object[] | { error: object } | undefined} messages undefined = not known yet, so
   *   everything that comes later is new
   */
  startSession(session, messages) {
    if (session === this.#session) return;
    this.#session = session;
    this.#lastId = null;
    if (messages?.error) return;
    this.#lastId = messages ? newestId(messages) : 0;
  }

  show(messages) {
    if (this.#lastId === null) {
      this.#lastId = newestId(messages);
      return;
    }
    const store = apiStore();
    // Not reachable until now: the end of this poll pass would take the toast away again. The next
    // one calls here once more.
    if (!store.closeErrorModal) return;
    const unseen = messages.filter(
      ({ id, time, text }) =>
        id > this.#lastId && !this.#shownByHub.includes(messageKey(time, text))
    );
    this.#lastId = Math.max(this.#lastId, newestId(messages));
    unseen.slice(-MAX_POPUPS).forEach((message) => store.showNotification(toNotification(message)));
  }
}

export const messagePopups = new MessagePopups();

// Every write renders the dialogs anew, and most poll passes bring nothing new. Compared is what the
// stores hold too: others clear them, e.g. when the rig is lost.
let writtenDialogs = {};
let writtenProgress = {};
const writtenSequence = {};
let writtenAutofocus = {};
let writtenFlats = {};

function writeDialogs(list) {
  const { isPINS } = apiStore();
  const dialogStore = useDialogStore();
  const messageboxStore = useMessageboxStore();
  if (
    list === writtenDialogs.list &&
    isPINS === writtenDialogs.isPINS &&
    toRaw(dialogStore.dialogs) === writtenDialogs.dialogs &&
    toRaw(messageboxStore.messageboxes) === writtenDialogs.boxes
  ) {
    return;
  }
  // On PINS a message box has a window of its own, on NINA it is a dialog like the others.
  const isBox = ({ type }) => isPINS && type === DIALOG_TYPES.messageBox;
  const dialogs = list.filter((dialog) => !isBox(dialog)).map((dialog) => toDialog(dialog, isPINS));
  const boxes = list.filter(isBox).map(toMessageBox);
  dialogStore.dialogs = dialogs;
  messageboxStore.messageboxes = boxes;
  writtenDialogs = { list, isPINS, dialogs, boxes };
}

function writeProgress(list) {
  const store = useProgressStore();
  if (list === writtenProgress.list && toRaw(store.progresses) === writtenProgress.progresses) {
    return;
  }
  const entries = Object.fromEntries(list.map((entry) => [entry.source, toProgress(entry)]));
  // An entry keeps its place while others come and go, v3 sorts them by name.
  const sources = new Set([...Object.keys(store.progresses), ...Object.keys(entries)]);
  const progresses = Object.fromEntries(
    [...sources].filter((source) => entries[source]).map((source) => [source, entries[source]])
  );
  store.progresses = progresses;
  writtenProgress = { list, progresses };
}

function writeSequence(topic) {
  const store = useSequenceStore();
  const { loaded, running, target, targetCount = 0, runningItems = [] } = topic;
  // Different from what was known, also from the old way in between; or the store was emptied,
  // e.g. because the rig was lost.
  const isNews =
    store.lastConfirmedSequenceRunning !== running || store.sequenceIsLoaded !== loaded;
  let { aheadSince } = writtenSequence;
  if (store.sequenceRunning === running) aheadSince = null;
  else aheadSince ??= Date.now();
  if (isNews || (aheadSince !== null && Date.now() - aheadSince >= BUTTON_AHEAD_MS)) {
    aheadSince = null;
    store.confirmSequenceRunning(running);
  }
  const isWritten = topic === writtenSequence.topic && store.sequenceIsLoaded === loaded;
  writtenSequence.aheadSince = aheadSince;
  if (isWritten) return;

  const targetName = target?.name ?? '';
  store.$patch((state) => {
    state.sequenceIsLoaded = loaded;
    state.targetName = targetName;
    if (targetName) state.lastTargetName = targetName;
    state.runningTargetIndex = target ? target.number - 1 : -1;
    state.targetCount = targetCount;
    state.runningItems = runningItems.map(({ name }) => name);
    // Only the old sequence page shows them, and no rig with v3 has that page.
    state.runningConditions = [];
  });
  writtenSequence.topic = topic;
  // The tree is only kept up to date while somebody looks at it.
  const treeStore = useSequenceV2Store();
  if (treeStore.isFetching()) treeStore.fetchStatusUpdate();
}

function writeAutofocus(topic) {
  const store = apiStore();
  // Like the infos of the devices, see publish() in liveState.js
  if (store.isFocuserConnected) {
    // Only a new run: the one that was canceled may still be running for a moment.
    if (topic.running && !store.focuserAfInfo?.autofocus_running) store.afCancelled = false;
    store.writeInfo('focuserAfInfo', toAutofocusInfo(topic));
  }
  const autofocusStore = useAutofocusStore();
  const position = store.focuserInfo?.Position;
  const hasPosition = Number.isFinite(position);
  if (
    topic === writtenAutofocus.topic &&
    toRaw(autofocusStore.points) === writtenAutofocus.points &&
    (writtenAutofocus.isOrdered || !hasPosition)
  ) {
    return;
  }
  // When the app opens during a run, the points may be there before the focuser: their order is a
  // guess until then and must not be kept.
  const before = writtenAutofocus.isOrdered ? autofocusStore : undefined;
  const isSameRun = before?.lastStartTime === (topic.run ?? topic.lastRun)?.startedAt;
  const run = toAutofocusRun(topic, before, position);
  autofocusStore.$patch((state) => Object.assign(state, run));
  writtenAutofocus = { topic, points: run.points, isOrdered: hasPosition || isSameRun };
}

function writeFlats(topic) {
  // Not reachable until now: the end of this poll pass would take away the result of a run and the
  // question about the cover. The next one calls here once more.
  if (!apiStore().closeErrorModal) return;
  const store = useFlatassistantStore();
  store.serverWorkflow = true;
  if (topic !== writtenFlats.topic || toRaw(store.status) !== topic) {
    store.applyServerStatus(topic);
    writtenFlats = { topic };
  } else if (topic.State === 'Running' && topic.WaitingForCover) {
    // Asks once per run, and again if the answer did not get through
    store.promptCoverConfirmation(topic.RunId);
  }
}

/** Topic -> writes it to the stores. Called again with the same content in every poll pass. */
export const LIST_TOPICS = {
  dialogs: writeDialogs,
  messages: (messages) => messagePopups.show(messages),
  progress: writeProgress,
  sequence: writeSequence,
  autofocus: writeAutofocus,
  flats: writeFlats,
  images: (images) => imageHistory.show(images),
  // Only says that the profile has to be read again, see isProfileOutdated() in the store.
  profile: () => {},
  jobs: (jobs) => {
    rigJobs.show(jobs);
    useStorageStore().showJobs(jobs);
  },
  livestack: (topic) => livestackTopic.show(topic),
  tppa: (topic) => tppaOverV3.show(topic),
  storage: (topic) => useStorageStore().showDrives(topic),
};

/** The stores nobody else writes must not keep what v3 no longer delivers. */
export function forgetMissing(isDelivered) {
  if (!isDelivered('storage')) useStorageStore().forgetDrives();
  if (!isDelivered('jobs')) useStorageStore().forgetJobs();
}
