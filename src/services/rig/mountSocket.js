// Steering the mount over /ws/mount, see CONTRACT.md, "Manual slewing". Knows one press at a time;
// when one begins and how long it is held is up to mountSteering.js.
import { getPluginSocketUrl } from '@/services/api/core';
import { useMountStore } from '@/store/mountStore';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { ReconnectingWebSocket } from '@/utils/reconnectingWebSocket';
import { onMountMove } from './mountMoves';
import { rigInfo } from './rigInfo';

// The rig answers every message with its state, and sends one first on a new connection.
export const STATE_TIMEOUT_MS = 1500;
// A stop aborts whatever moves the mount when it arrives. After that long this can be a slew that
// was started meanwhile, so the user has to decide anew.
export const STOP_VALID_MS = 30000;

class MountSocket {
  /** Set by mountSteering.js: { ended(), error({ code, message }) }. */
  callbacks = null;

  // Only after the first state: what is sent earlier can get lost.
  #isReady = false;
  // Number of the last press. Goes on counting across connections, so it is new for each of them.
  #press = 0;
  #isPressed = false;
  // The rig has shown the press in its state. Before that, a state can be from before the press.
  #isAccepted = false;
  // When the stop was pressed that the rig has not confirmed yet
  #stopPressedAt = null;
  #stopTimer = null;
  // The page is gone, only the stop is still to be delivered.
  #closesAfterStop = false;
  // Messages whose state has not come back yet
  #unanswered = 0;
  #stateTimer = null;

  #socket = new ReconnectingWebSocket({
    name: 'MountSteering',
    getUrl: () => getPluginSocketUrl('/ws/mount'),
    canReconnect: () => apiStore().isTnsPluginConnected,
    onOpen: () => this.#expectState(),
    onClose: () => this.#lost(),
    onMessage: (message) => this.#onMessage(message),
  });

  connect() {
    this.#closesAfterStop = false;
    this.#lost();
    return this.#socket.connect();
  }

  disconnect() {
    this.#closesAfterStop = false;
    this.#endStop();
    if (this.#isPressed) this.release();
    this.#lost();
    this.#socket.disconnect();
  }

  /** Like disconnect(), but a stop on its way is seen through first. */
  leave() {
    if (this.#isPressed) this.release();
    if (this.#isStopMissing()) this.#closesAfterStop = true;
    else this.disconnect();
  }

  resumeAfterBackground() {
    this.#lost();
    this.#socket.resumeReconnect();
  }

  /** A press that is still held ends with the new one, without a release in between. */
  move(direction) {
    this.#press++;
    this.#isPressed = true;
    this.#isAccepted = false;
    const rate = rigInfo.capabilities?.manualSlewRate
      ? Number(useSettingsStore().mount.slewRate)
      : undefined;
    this.#send({ type: 'move', press: this.#press, direction, rate });
    this.dropStop();
  }

  hold() {
    this.#send({ type: 'hold', press: this.#press });
  }

  release() {
    this.#isPressed = false;
    this.#send({ type: 'release', press: this.#press });
  }

  /** Always sent, whatever moves the mount; without a connection as soon as there is one again. */
  stop() {
    this.#isPressed = false;
    this.#stopPressedAt = Date.now();
    clearTimeout(this.#stopTimer);
    this.#stopTimer = setTimeout(() => this.#endStop(), STOP_VALID_MS);
    if (this.#isReady) this.#sendStop();
  }

  /** Whether the rig may not have got the stop: it has when all messages are answered. */
  #isStopMissing() {
    return this.#stopPressedAt !== null && !(this.#isReady && !this.#unanswered);
  }

  /** The stop is confirmed, or nothing more can be done for it: then the user has to know. */
  #endStop() {
    const isMissing = this.#isStopMissing();
    this.dropStop();
    if (isMissing) this.callbacks?.error({ code: 'mount.stopNotSent' });
  }

  /** The user moves the mount again: sent now, the stop would abort that. */
  dropStop() {
    clearTimeout(this.#stopTimer);
    this.#stopPressedAt = null;
    if (this.#closesAfterStop) this.disconnect();
  }

  #sendStop() {
    // The number keeps a move from starting that is overtaken by the stop on its way.
    this.#send({ type: 'stop', press: this.#press || undefined });
  }

  #send(message) {
    if (this.#socket.send(message)) this.#expectState();
  }

  #expectState() {
    this.#unanswered++;
    if (!this.#stateTimer) this.#startStateTimer();
  }

  #startStateTimer() {
    this.#stateTimer = setTimeout(() => {
      console.warn('[MountSteering] no state, connecting anew');
      this.#lost();
      this.#socket.forceReconnect().catch(() => {});
    }, STATE_TIMEOUT_MS);
  }

  /** The connection is gone or about to be replaced. The rig stops the mount by itself. */
  #lost() {
    clearTimeout(this.#stateTimer);
    this.#stateTimer = null;
    this.#unanswered = 0;
    this.#isReady = false;
    useMountStore().wsIsConnected = false;
    this.#pressEnded();
  }

  #pressEnded() {
    if (!this.#isPressed) return;
    this.#isPressed = false;
    this.callbacks?.ended();
  }

  #onMessage(message) {
    // Closed on purpose, but not gone yet
    if (!this.#socket.shouldReconnect) return;
    if (message?.type === 'state') this.#onState(message);
    else if (message?.type === 'error') this.#onError(message);
  }

  #onState({ state, yours, press }) {
    clearTimeout(this.#stateTimer);
    this.#stateTimer = null;
    // One can also come because another client steers.
    this.#unanswered = Math.max(0, this.#unanswered - 1);
    if (this.#unanswered) this.#startStateTimer();
    if (!this.#isReady) {
      this.#onFirstState();
      return;
    }
    if (state !== 'moving' && !this.#unanswered) this.#endStop();
    if (state === 'moving' && yours && press === this.#press) this.#isAccepted = true;
    else if (this.#isAccepted) this.#pressEnded();
  }

  #onFirstState() {
    // The timer stands still while the app sleeps.
    if (this.#stopPressedAt !== null && Date.now() - this.#stopPressedAt > STOP_VALID_MS) {
      this.#endStop();
      // Kept only for the stop
      if (!this.#socket.shouldReconnect) return;
    }
    this.#isReady = true;
    useMountStore().wsIsConnected = true;
    if (this.#stopPressedAt !== null) this.#sendStop();
  }

  #onError({ code, message, press }) {
    // About a press before the one that is held now: the user has gone on already.
    if (press !== undefined && press !== this.#press) return;
    // This one is about the end of an earlier press, whoever's it was.
    if (code !== 'mount.stopNotConfirmed') this.#pressEnded();
    this.callbacks?.error({ code, message });
  }
}

const mountSocket = new MountSocket();
onMountMove(() => mountSocket.dropStop());
export default mountSocket;
