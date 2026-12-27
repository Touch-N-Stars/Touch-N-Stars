// The jobs of the v3 contract (docs/rebuild/CONTRACT.md, "Jobs"): commands that go on when their
// request has long been answered. The topic `jobs` brings them, through the event socket or, while
// that is down, with the state that is read instead. Nothing here sends a command.
import { getUrls } from '@/services/api/core';
import { apiStore } from '@/store/store';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import { handleFailureEvent, toastBackendError } from '@/utils/backendErrors';
import { createPoller } from '@/utils/poller';
import { rigErrorText } from './errorTexts';
import liveState from './liveState';
import { readRig, RigCommandError } from './rigCommands';

// How often the rig is asked for a followed job the topic does not show
export const JOB_POLL_MS = 3000;
const JOB_TIMEOUT_MS = 5000;
// Unanswered questions in a row after which nobody waits any longer. Counted instead of timed: a
// phone that was asleep has not asked.
export const MAX_MISSES = 10;

// How long a started job counts as running although the topic does not show it
const STARTED_MS = 10000;

const AUTOFOCUS = 'focuser.autofocus';
const CAPTURE = 'camera.capture';

// Nobody waits for these. The ninaAPI reports their failure as an event to every client, this is the
// event of the same meaning.
const FAILURE_EVENTS = {
  'filterwheel.changeFilter': { Event: 'FILTERWHEEL-CHANGE-FAILED' },
  'focuser.move': { Event: 'FOCUSER-MOVE-FAILED' },
  'mount.park': { Event: 'MOUNT-PARK-FAILED' },
  'mount.home': { Event: 'MOUNT-HOME-FAILED' },
  'rotator.move': { Event: 'ROTATOR-MOVE-FAILED' },
  'rotator.moveMechanical': { Event: 'ROTATOR-MOVE-FAILED' },
  'flatdevice.open': { Event: 'FLATDEVICE-COVER-FAILED' },
  'flatdevice.close': { Event: 'FLATDEVICE-COVER-FAILED' },
  'flatdevice.light': { Event: 'FLATDEVICE-LIGHT-FAILED' },
  'flatdevice.brightness': { Event: 'FLATDEVICE-BRIGHTNESS-FAILED' },
  'dome.open': { Event: 'DOME-SHUTTER-FAILED', Action: 'opening' },
  'dome.close': { Event: 'DOME-SHUTTER-FAILED', Action: 'closing' },
};

// The old way does not tell about these at all.
const FAILURE_TITLES = {
  'camera.cool': 'components.backendErrors.cooling',
  'camera.warm': 'components.backendErrors.warming',
  'guidecamera.cool': 'components.backendErrors.cooling',
  'guidecamera.warm': 'components.backendErrors.warming',
  'storage.copy': 'components.backendErrors.usbCopy',
  'files.copy': 'plugins.filebrowser.transfer.failedTitle',
  'files.move': 'plugins.filebrowser.transfer.failedTitle',
};

const isRunning = (job) => job.state === 'running';
const currentUrl = () => getUrls().API_URL;

class RigJobs {
  // Of the last list, by id
  #jobs = new Map();
  #session = null;
  #url = null;
  // Ids of the jobs whose end is known. null until the first list of a session: what ended before
  // is no news.
  #ended = null;
  // Type -> { id, at } of a job this app has started and the topic has not shown yet
  #started = new Map();
  // { id, type, url, session, misses, resolve, reject }
  #waiting = new Set();
  // { type, url, resolve }, see appears()
  #watching = new Set();
  #poller = createPoller(() => this.#check(), JOB_POLL_MS);

  /** The topic, called again with the same content in every poll pass. */
  show(jobs) {
    const { session } = liveState;
    if (session !== this.#session || currentUrl() !== this.#url) {
      this.#ended = null;
      this.#started.clear();
    }
    this.#session = session;
    this.#url = currentUrl();
    this.#jobs = new Map(jobs.map((job) => [job.id, job]));
    for (const id of this.#jobs.keys()) this.#forgetStarted(id);
    this.#tellEnds();
    for (const waiter of [...this.#waiting]) {
      if (waiter.url !== this.#url || (waiter.session ?? session) !== session) {
        this.#giveUp(waiter, 'the rig or its session has changed');
        continue;
      }
      waiter.session = session;
      const job = this.#jobs.get(waiter.id);
      if (job) this.#take(waiter, job);
    }
    for (const watcher of [...this.#watching]) {
      if (watcher.url !== this.#url) continue;
      const id = this.running(watcher.type);
      if (id) watcher.resolve(id);
    }
  }

  /** A command was answered with a job. */
  started(type, id) {
    if (!this.#jobs.has(id)) this.#started.set(type, { id, at: Date.now() });
  }

  #forgetStarted(id) {
    for (const [type, started] of this.#started) if (started.id === id) this.#started.delete(type);
  }

  /** The id of the running job of a type, whoever started it. */
  running(type) {
    if (this.#url !== currentUrl()) return undefined;
    const job = this.#shown.find((job) => job.type === type && isRunning(job));
    if (job) return job.id;
    // Not in the topic: what is asked for by its id, or has only just begun
    const waiter = [...this.#waiting].find(({ type: other, url }) => {
      return other === type && url === this.#url;
    });
    if (waiter) return waiter.id;
    const started = this.#started.get(type);
    return started && Date.now() - started.at <= STARTED_MS ? started.id : undefined;
  }

  /** A job of the topic by its id, undefined if it does not show it. */
  get(id) {
    return this.#url === currentUrl() ? this.#shown.find((job) => job.id === id) : undefined;
  }

  /** The job of a type that was started last, running or not. */
  last(type) {
    if (this.#url !== currentUrl()) return undefined;
    return this.#shown
      .filter((job) => job.type === type)
      .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
      .at(-1);
  }

  /** The list as far as it is known: a topic that failed or is gone says nothing about any job. */
  get #shown() {
    return liveState.delivered('jobs') ?? [];
  }

  /** Resolves to the id of a running job of a type once there is one, to undefined after `ms`. */
  appears(type, ms) {
    return new Promise((resolve) => {
      const watcher = { type, url: currentUrl() };
      const timer = setTimeout(() => watcher.resolve(), ms);
      watcher.resolve = (id) => {
        clearTimeout(timer);
        this.#watching.delete(watcher);
        resolve(id);
      };
      this.#watching.add(watcher);
      const id = this.running(type);
      if (id) watcher.resolve(id);
    });
  }

  /**
   * Waits until a job has ended.
   * @param {string} type
   * @param {string} id
   * @returns {Promise<object>} its result
   * @throws {RigCommandError} with the code of the job if it failed, `isCanceled` if it was canceled,
   *   `isObsolete` if nobody will ever know, without a code if the rig no longer answers
   */
  follow(type, id) {
    return new Promise((resolve, reject) => {
      const { session } = liveState;
      const waiter = { id, type, url: currentUrl(), session, misses: 0, resolve, reject };
      this.#waiting.add(waiter);
      // The topic can be ahead of the answer that brought the id.
      const job = this.#url === waiter.url && this.#jobs.get(id);
      if (job) this.#take(waiter, job);
      if (this.#waiting.size > 0) this.#poller.start();
    });
  }

  #take(waiter, job) {
    waiter.misses = 0;
    if (isRunning(job)) return;
    if (job.state === 'succeeded') {
      this.#remove(waiter);
      waiter.resolve(job.result ?? {});
    } else if (job.state === 'canceled') {
      this.#fail(waiter, { message: `${job.type} was canceled`, isCanceled: true });
    } else {
      this.#fail(waiter, { code: job.error?.code, message: job.error?.message ?? 'failed' });
    }
  }

  #giveUp(waiter, message) {
    this.#fail(waiter, { message, isObsolete: true });
  }

  #fail(waiter, failure) {
    this.#remove(waiter);
    waiter.reject(new RigCommandError(failure));
  }

  #remove(waiter) {
    this.#waiting.delete(waiter);
    this.#forgetStarted(waiter.id);
    if (this.#waiting.size === 0) this.#poller.stop();
  }

  async #check() {
    if (isAppBackgrounded.value) return;
    await Promise.all([...this.#waiting].map((waiter) => this.#ask(waiter)));
  }

  async #ask(waiter) {
    if (waiter.url !== currentUrl()) return this.#giveUp(waiter, 'another rig was chosen');
    // The topic will tell.
    if (liveState.isDelivering && this.#shown.some(({ id }) => id === waiter.id)) return;
    let job;
    try {
      job = await readRig(`jobs/${encodeURIComponent(waiter.id)}`, { timeout: JOB_TIMEOUT_MS });
    } catch (error) {
      if (!this.#waiting.has(waiter) || error.isAborted || isAppBackgrounded.value) return;
      if (error.isObsolete) this.#giveUp(waiter, error.message);
      else if (error.status === 404) this.#giveUp(waiter, `the job ${waiter.id} is gone`);
      else if (++waiter.misses >= MAX_MISSES) this.#fail(waiter, { message: error.message });
      return;
    }
    if (this.#waiting.has(waiter)) this.#take(waiter, job);
  }

  #tellEnds() {
    // Not reachable until now: the end of this poll pass would take the toast away again.
    if (!apiStore().closeErrorModal) return;
    const ended = [...this.#jobs.values()].filter((job) => !isRunning(job));
    const known = this.#ended;
    this.#ended = new Set(ended.map(({ id }) => id));
    if (!known) return;
    const news = ended.filter(({ id }) => !known.has(id));
    news.filter(({ state }) => state === 'failed').forEach(tellFailure);
    // The capture itself succeeds as soon as there is a picture.
    for (const { result } of news) {
      if (result?.save?.state !== 'failed') continue;
      const Error = rigErrorText(result.save.error);
      toastBackendError({ Error }, 'components.backendErrors.captureSave');
    }
    // Its stars are known only now, the picture was shown long ago.
    if (news.some(({ type, result }) => type === CAPTURE && result?.stars)) {
      apiStore().fetchLastImageStats();
    }
  }
}

function tellFailure({ id, type, error }) {
  console.warn(`[Rig] job ${id} (${type}) failed: ${error?.code} ${error?.message}`);
  const Error = rigErrorText(error);
  if (FAILURE_EVENTS[type]) {
    handleFailureEvent({ ...FAILURE_EVENTS[type], Error });
  } else if (FAILURE_TITLES[type]) {
    toastBackendError({ Error }, FAILURE_TITLES[type]);
  } else if (type === AUTOFOCUS && error?.code !== 'focuser.autofocusFailed') {
    // That one is in the topic `autofocus`, with its reason.
    toastBackendError({ Error }, 'components.backendErrors.autofocusRun');
  }
}

const rigJobs = new RigJobs();
export default rigJobs;
