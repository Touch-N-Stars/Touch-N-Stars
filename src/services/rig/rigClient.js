// The connection to the plugin's v3 contract: finds out whether the rig speaks it and keeps the
// live state up to date as docs/rebuild/CONTRACT.md, "Connecting", says. Runs only while the
// developer switch settingsStore.rigConnectionMode is not on 'legacy'.
//
// It has no lifecycle of its own: rigConnections.js drives it together with the other connections.
import { getPluginSocketUrl, getUrls, rawHttp } from '@/services/api/core';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import { createPoller } from '@/utils/poller';
import { ReconnectingWebSocket } from '@/utils/reconnectingWebSocket';
import liveState, { rigConnectionMode } from './liveState';

export const SILENCE_MS = 12000;
export const STATE_POLL_MS = 2000;
export const START_OVER_MS = 1000;
const START_OVER_MAX_MS = 10000;
const REQUEST_TIMEOUT_MS = 5000;
// Failed readings in a row after which v3 counts as gone. Less would open and close all hubs again
// and again on a bad network.
export const MAX_FAILED_READS = 3;

// 0 is the draft, which becomes version 1.
const CONTRACT_VERSIONS = [0, 1];
/** An older plugin may answer an unknown address with the start page of the app. */
export const knowsContract = (info) => CONTRACT_VERSIONS.includes(info?.contractVersion);

/** The growing pause between two attempts. Only a connection that was really live resets it. */
class RetryPause {
  #ms = START_OVER_MS;

  next() {
    const ms = this.#ms;
    this.#ms = Math.min(ms * 2, START_OVER_MAX_MS);
    return ms;
  }

  reset() {
    this.#ms = START_OVER_MS;
  }
}

/**
 * One connection to one rig. Never reused: after close() nothing it still receives has an effect,
 * so a late answer of the previous rig cannot reach a store.
 */
class RigConnection {
  #closed = false;
  #pause;
  #askAgain;
  #urls;
  #socket;
  // { session, seq } of what liveState holds, null while that is nothing
  #known = null;
  // The events are applied to it
  #isLive = false;
  // Events since the socket opened, until the state is there. A new list for every socket.
  #buffer = null;
  // Raised when an outage is over: a state requested during it is outdated then.
  #outage = 0;
  // Since the last state that was read. What has never delivered is given up at once.
  #failedReads = MAX_FAILED_READS;
  #silenceTimer = null;
  // Set while a new dial is waiting
  #startOverTimer = null;
  #statePoller = createPoller(() => this.#readStateWhileDown(), STATE_POLL_MS, {
    immediate: true,
  });

  /**
   * @param {RetryPause} pause shared by the connections to this rig
   * @param {() => void} askAgain replaces this connection by a new one, which asks /info again
   */
  constructor(pause, askAgain) {
    const { API_URL } = getUrls();
    const eventsUrl = getPluginSocketUrl('/ws/events');
    this.#pause = pause;
    this.#askAgain = askAgain;
    this.#urls = { info: `${API_URL}v3/info`, state: `${API_URL}v3/state` };
    this.#socket = new ReconnectingWebSocket({
      name: 'RigEvents',
      getUrl: () => eventsUrl,
      onOpen: () => this.#onOpen(),
      // Its own loop is not used: its pause starts anew with every socket that opens.
      onClose: () => this.#startOver('socket closed'),
      onMessage: (message) => this.#onMessage(message),
    });
  }

  async open() {
    let info;
    try {
      info = await this.#get(this.#urls.info);
    } catch (error) {
      if (this.#closed) return;
      const status = error.response?.status;
      // No answer or a failing server says nothing about the plugin.
      if (!status || status >= 500) this.#askAgain();
      else this.#useOldPaths(`no v3 contract (HTTP ${status})`);
      return;
    }
    if (this.#closed) return;
    if (!knowsContract(info)) {
      this.#useOldPaths('no known v3 contract');
      return;
    }
    console.log(`[Rig] v3 contract ${info.contractVersion}, mode ${rigConnectionMode()}`);
    this.#dial();
  }

  #useOldPaths(reason) {
    console.log(`[Rig] ${reason}, using the old paths`);
    liveState.release({ hasNoV3: true });
  }

  /** Leaves it to the caller what becomes of the live state. */
  close() {
    this.#closed = true;
    this.#outage++;
    this.#isLive = false;
    this.#buffer = null;
    clearTimeout(this.#silenceTimer);
    clearTimeout(this.#startOverTimer);
    this.#statePoller.stop();
    this.#socket.disconnect();
  }

  async #get(url) {
    return (await rawHttp.get(url, { timeout: REQUEST_TIMEOUT_MS })).data;
  }

  async #getState() {
    const state = await this.#get(this.#urls.state);
    if (!state?.session || !state.topics) throw new Error('not a v3 state');
    return state;
  }

  /** Never replaces a state by an older one: two requests can overtake each other. */
  #take(state) {
    if (state.session === this.#known?.session && state.seq < this.#known.seq) return;
    this.#known = { session: state.session, seq: state.seq };
    this.#failedReads = 0;
    liveState.replace(state);
  }

  #dial() {
    // A failed dial ends in onClose; the promise is of no interest.
    this.#socket.connect().catch(() => {});
  }

  #onOpen() {
    if (this.#closed) return;
    this.#buffer = [];
    this.#watchSilence();
  }

  #watchSilence() {
    clearTimeout(this.#silenceTimer);
    this.#silenceTimer = setTimeout(
      () => this.#startOver(`no message for ${SILENCE_MS / 1000} s`),
      SILENCE_MS
    );
  }

  #onMessage(message) {
    if (this.#closed || !Number.isInteger(message?.seq)) return;
    if (this.#isLive) {
      this.#watchSilence();
      if (this.#apply(message)) this.#pause.reset();
    } else if (this.#buffer) {
      this.#watchSilence();
      this.#buffer.push(message);
      // Not before the first message: only then the plugin has this client on its list.
      if (this.#buffer.length === 1) this.#goLive();
    }
  }

  async #goLive() {
    const buffer = this.#buffer;
    let state;
    try {
      state = await this.#getState();
    } catch (error) {
      if (buffer === this.#buffer) this.#startOver(`state not readable: ${error.message}`);
      return;
    }
    // This socket is gone, perhaps there is another one.
    if (buffer !== this.#buffer) return;

    this.#statePoller.stop();
    this.#outage++;
    this.#take(state);
    this.#isLive = true;
    this.#buffer = null;
    console.log(`[Rig] live: session ${this.#known.session}, seq ${this.#known.seq}`);
    buffer.every((event) => this.#apply(event));
  }

  /** @returns {boolean} false if the connection has to start over */
  #apply(event) {
    if (event.session !== this.#known.session) {
      this.#startOver('new session');
      return false;
    }
    if (event.seq > this.#known.seq + (event.type === 'heartbeat' ? 0 : 1)) {
      this.#startOver(`gap after ${this.#known.seq}, got ${event.seq}`);
      return false;
    }
    // Otherwise the state contained it already.
    if (event.seq > this.#known.seq) {
      this.#known.seq = event.seq;
      if (event.type === 'changed') liveState.change(event.topic, event.data);
      else liveState.happened(event.topic, event.type, event.data);
    }
    return true;
  }

  /** The socket is gone or no longer trustworthy: replaces it and reads the state meanwhile. */
  #startOver(reason) {
    // Closing the socket below ends up here once more.
    if (this.#closed || this.#startOverTimer) return;
    this.#startOverTimer = setTimeout(() => {
      this.#startOverTimer = null;
      this.#dial();
    }, this.#pause.next());
    console.warn(`[Rig] starting over: ${reason}`);
    clearTimeout(this.#silenceTimer);
    this.#isLive = false;
    this.#buffer = null;
    this.#socket.disconnect();
    // Only the first loss: what has been read during the outage stays valid while dials fail.
    if (this.#statePoller.isRunning()) return;
    this.#known = null;
    liveState.suspend();
    this.#statePoller.start();
  }

  async #readStateWhileDown() {
    const outage = this.#outage;
    try {
      const state = await this.#getState();
      if (outage === this.#outage) this.#take(state);
    } catch (error) {
      if (outage !== this.#outage) return;
      this.#known = null;
      this.#failedReads++;
      // The plugin answers but no longer knows v3.
      if (error.response?.status === 404) this.#askAgain();
      else if (this.#failedReads >= MAX_FAILED_READS) liveState.release();
      else liveState.suspend();
    }
  }
}

class RigClient {
  #connection = null;
  #pause = new RetryPause();
  // Set while a rig that could not be asked is left alone
  #waitTimer = null;

  /**
   * Makes sure there is a connection if the switch asks for one. Called in every poll cycle once
   * the plugin has answered; a rig without v3 is asked again only after disconnect().
   */
  connect() {
    if (rigConnectionMode() === 'legacy') {
      this.disconnect();
      return;
    }
    // A poll cycle can outlast the switch to the background.
    if (this.#connection || this.#waitTimer || isAppBackgrounded.value) return;
    const connection = new RigConnection(this.#pause, () => {
      connection.close();
      liveState.release();
      this.#connection = null;
      this.#waitTimer = setTimeout(() => (this.#waitTimer = null), this.#pause.next());
    });
    this.#connection = connection;
    connection.open();
  }

  disconnect() {
    this.#connection?.close();
    this.#connection = null;
    liveState.forget();
    clearTimeout(this.#waitTimer);
    this.#waitTimer = null;
    this.#pause.reset();
    liveState.finishComparison();
  }
}

const rigClient = new RigClient();
export default rigClient;
