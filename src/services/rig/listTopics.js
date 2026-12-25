// The topics of the v3 contract that are lists instead of a device: how each gets into its store.
// Only liveState.js calls this.
import { toRaw } from 'vue';
import { apiStore } from '@/store/store';
import { useDialogStore } from '@/store/dialogStore';
import { useMessageboxStore } from '@/store/messageboxStore';
import { useProgressStore } from '@/store/progressStore';
import { DIALOG_TYPES, toDialog, toMessageBox, toNotification, toProgress } from './oldShapes';

// After a long gap only the newest ones are worth interrupting the user.
const MAX_POPUPS = 3;
// As many as the plugin keeps
const MAX_NOTED = 50;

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

/** Topic -> writes its list to the stores. Called again with the same list in every poll pass. */
export const LIST_TOPICS = {
  dialogs: writeDialogs,
  messages: (messages) => messagePopups.show(messages),
  progress: writeProgress,
};
