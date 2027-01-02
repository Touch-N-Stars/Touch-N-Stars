// The polar alignment (TPPA) over the v3 contract: the topic `tppa` and its commands, see "Topic
// `tppa`" and "TPPA commands" in docs/rebuild/CONTRACT.md. For the TPPA page and the AAPA plugin it
// looks like the socket of the ninaAPI, ./legacy/websocketTppa.js. tppaConnection.js chooses between
// the two.
//
// Unlike that socket the topic also knows an alignment that was started, paused or stopped elsewhere,
// and still has the last measurement when the app is opened again.
import { useTppaStore } from '@/store/tppaStore';
import { hasNoAnswer, toastBackendError } from '@/utils/backendErrors';
import { answer, start } from './commandRunner';
import { rigErrorText } from './errorTexts';
import rigJobs from './rigJobs';

const JOB = 'tppa.align';
// The plugin says after 8 s that the alignment has not ended.
const STOP_TIMEOUT_MS = 15000;
const REQUEST_CANCELED = 499;
const STAYS = { autoClose: false };
// How long the button may be ahead of the topic
const AHEAD_MS = 3000;

const isAtWork = (topic) => ['running', 'pausing', 'paused'].includes(topic?.state);
const isPaused = (topic) => ['pausing', 'paused'].includes(topic?.state);

const isTrue = (value) => String(value) === 'true';
const isGiven = (value) => value !== undefined && value !== null && value !== '';

/** The start message of the old socket, see buildTppaStartMessage(), as the body of the command. */
function toStartBody(message) {
  const { ManualMode, StartFromCurrentPosition, EastDirection, Filter } = message;
  const body = {
    manualMode: isTrue(ManualMode),
    startFromCurrentPosition: isTrue(StartFromCurrentPosition),
  };
  if (isGiven(EastDirection)) body.eastDirection = isTrue(EastDirection);
  // 0 is what older versions of the app could store for "that of the profile"
  if (Number(message.ExposureTime) > 0) body.exposureTime = Number(message.ExposureTime);
  if (isGiven(message.Gain)) body.gain = Number(message.Gain);
  if (isGiven(message.Binning)) body.binning = Number(message.Binning);
  if (isGiven(Filter)) body.filter = Filter;
  return body;
}

class TppaOverV3 {
  #isOpen = false;
  #topic = null;
  // The start whose end nobody knows yet. The topic says `idle` until TPPA has begun.
  #start = null;
  // `startedAt` of the alignment whose failure was already shown
  #toldFailure = null;
  // The pause or its end the user has just asked for, { isPause, until }
  #asked = null;
  // The stop on its way: the page has ended the alignment already, so what still comes is not told
  #stop = null;
  #statusCallback = null;
  #listeners = new Set();

  // --- What the old socket has too -----------------------------------------------

  setStatusCallback(callback) {
    this.#statusCallback = callback;
  }

  /** With `replay` a new listener gets where the alignment stands. */
  addMessageListener(listener, { replay = false } = {}) {
    const isNew = !this.#listeners.has(listener);
    this.#listeners.add(listener);
    if (replay && isNew && this.#isOpen) this.#tellAll(listener);
    return () => this.#listeners.delete(listener);
  }

  isOpen() {
    return this.#isOpen;
  }

  async connect() {
    if (this.#isOpen) return;
    this.#isOpen = true;
    this.#statusCallback?.('connected');
    this.#tellAll((message) => this.#emit(message));
  }

  disconnect() {
    // The next one can be another rig.
    this.#topic = null;
    this.#start = null;
    this.#toldFailure = null;
    this.#asked = null;
    this.#stop = null;
    if (!this.#isOpen) return;
    this.#isOpen = false;
    this.#statusCallback?.('Closed');
  }

  /** @returns {boolean} whether it goes out; how it ends is told by messages */
  sendMessage(text) {
    if (!this.#isOpen) return false;
    const { Action, ...message } = JSON.parse(text);
    const actions = {
      'start-alignment': () => this.#align(message),
      'stop-alignment': () => this.#end(),
      'pause-alignment': () => this.#ask(true),
      'resume-alignment': () => this.#ask(false),
    };
    actions[Action]();
    return true;
  }

  // --- Commands ------------------------------------------------------------------

  async #align(message) {
    const begun = {};
    this.#start = begun;
    const result = await answer('tppa.start', async () => {
      const { jobId } = await start('tppa/start', toStartBody(message), { type: JOB });
      if (this.#start === begun) this.#emit({ Response: 'started procedure' });
      return rigJobs.follow(JOB, jobId);
    });
    // Started anew, or it was another rig
    if (this.#start !== begun) return;
    this.#start = null;
    // Nobody answers, but as far as is known it runs: the topic tells how it ends.
    if (hasNoAnswer(result) && isAtWork(this.#topic)) return;
    if (!result.Success && result.StatusCode !== REQUEST_CANCELED) {
      if (begun.hasRun) this.#tellFailure(result);
      else useTppaStore().problem = { key: 'validation', detail: result.Error };
      if (!begun.hasRun) this.#emit({ Error: result.Error });
    }
    // Also after a lost answer: then the topic tells whether it runs all the same.
    if (isAtWork(this.#topic)) return;
    if (!begun.hasRun) useTppaStore().clearRun();
    this.#ended();
  }

  #tellFailure(result) {
    this.#toldFailure = this.#topic?.startedAt;
    toastBackendError(result, 'components.tppa.problem.failed', STAYS);
    this.#emit({ Error: result?.Error });
  }

  /** The end of an alignment that nobody here waits for: the app was closed, or it began elsewhere. */
  #lookForFailure({ result, startedAt }) {
    if (this.#start || result !== 'failed' || this.#toldFailure === startedAt) return;
    const job = rigJobs.last(JOB);
    const isIts = job?.error && Date.parse(job.endedAt) >= Date.parse(startedAt);
    this.#tellFailure(isIts ? { Error: rigErrorText(job.error) } : null);
  }

  async #end() {
    const stop = {};
    this.#stop = stop;
    const result = await this.#send('stop', { timeout: STOP_TIMEOUT_MS });
    // Sent again, or it is another rig
    if (this.#stop !== stop) return;
    this.#stop = null;
    if (!isAtWork(this.#topic)) {
      if (result.Success) this.#ended();
    } else if (!result.Success) {
      // It goes on, so the page has to show it again.
      this.#tellAll((message) => this.#emit(message));
    }
  }

  #ask(isPause) {
    // The page pauses after the stop, which the plugin does by itself.
    if (this.#stop) return;
    this.#asked = { isPause, until: Date.now() + AHEAD_MS };
    this.#send(isPause ? 'pause' : 'resume');
  }

  /** The button follows the topic, but does not jump back while that has not caught up. */
  #showPause() {
    const isPause = isPaused(this.#topic);
    if (this.#asked?.isPause === isPause || Date.now() > this.#asked?.until) this.#asked = null;
    useTppaStore().isPause = this.#asked?.isPause ?? isPause;
  }

  async #send(action, options) {
    const result = await answer(`tppa.${action}`, () => start(`tppa/${action}`, {}, options));
    if (!result.Success && result.StatusCode !== REQUEST_CANCELED) {
      // The mount may still move: said until dismissed.
      toastBackendError(result, 'components.tppa.problem.commandFailed', STAYS);
      this.#asked = null;
      this.#showPause();
    }
    return result;
  }

  // --- The topic -----------------------------------------------------------------

  /** Called again with the same content in every poll pass. */
  show(topic) {
    if (topic === this.#topic) return;
    const before = this.#topic;
    this.#topic = topic;
    const store = useTppaStore();
    if (this.#start && isAtWork(topic)) this.#start.hasRun = true;
    if (isAtWork(topic) && this.#stop) return;
    if (isAtWork(topic)) store.setRunning(true);
    // Its answer was lost, but it runs.
    if (isAtWork(topic) && !isAtWork(before)) store.problem = null;
    if (this.#isOpen && !this.#stop) this.#tell(before, topic, (message) => this.#emit(message));
    // After the messages: the page takes every text but "Paused" for the end of the pause.
    this.#showPause();
    if (isAtWork(topic)) return;
    if (isAtWork(before)) this.#lookForFailure(topic);
    if (isAtWork(before) || (!before && !this.#start)) this.#ended();
  }

  #tell(before, now, emit) {
    // Over before the app was opened: nobody waits for its result.
    if (!before && !isAtWork(now) && !useTppaStore().isRunning) return;
    const isNewRun = before?.startedAt !== now.startedAt;
    if (now.last && (isNewRun || before?.last?.number !== now.last.number)) {
      emit({ Response: { ...now.last } });
    }
    if (!isAtWork(now)) return;
    const { state, progress = -1 } = now;
    const Status = state === 'paused' ? 'Paused' : now.status;
    const isNews =
      isNewRun ||
      state !== before.state ||
      now.status !== before.status ||
      now.progress !== before.progress;
    if (Status && isNews) emit({ Response: { Status, Progress: progress } });
  }

  #tellAll(emit) {
    if (!this.#topic) return;
    if (isAtWork(this.#topic)) useTppaStore().setRunning(true);
    this.#tell(null, this.#topic, emit);
    this.#showPause();
    if (!isAtWork(this.#topic) && !this.#start) {
      useTppaStore().endRun(this.#topic.result === 'finished');
      emit({ Response: 'stopped procedure' });
    }
  }

  #ended() {
    // Before the message, which cannot say whether somebody has stopped it
    useTppaStore().endRun(this.#topic?.result === 'finished');
    this.#emit({ Response: 'stopped procedure' });
  }

  #emit(message) {
    if (!this.#isOpen) return;
    for (const listener of this.#listeners) listener(message);
  }
}

const tppaOverV3 = new TppaOverV3();
export default tppaOverV3;
