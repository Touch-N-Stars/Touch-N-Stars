// Steering the mount by hand, for components: which way the rig takes it is decided here. A press
// begins with move() and ends with release(), with stop(), or because of the rig; then the user has
// to press anew. mountStore.lastDirection is the direction of our own press only.
import i18n from '@/i18n';
import { useMountStore } from '@/store/mountStore';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { slotNameKey } from '@/utils/deviceSlots';
import { rigErrorText } from './errorTexts';
import legacySocket from './legacy/websocketMountControl';
import { rigConnectionMode } from './liveState';
import mountSocket from './mountSocket';
import { rigInfo } from './rigInfo';

const HOLD_MS = 800;
// In case the end of a press goes unnoticed
const MAX_PRESS_MS = 30000;

const canMove = () => !apiStore().mountIsParked && Boolean(apiStore().mountInfo?.Connected);

class MountSteering {
  // Whether a page has opened it
  #isWanted = false;
  // The one of the two sockets in use, null while the rig has not said what it can
  #socket = null;
  #holdTimer = null;
  #maxPressTimer = null;
  #onError = null;
  // For the socket in use
  #callbacks = {
    // The press is over already, nothing has to be sent.
    ended: () => this.#endPress(),
    release: () => this.release(),
    error: (error) => this.#report(error),
  };

  /** That a stop did not arrive has to be seen even if the page is gone, or was left meanwhile. */
  #report(error) {
    if (this.#onError && error.code !== 'mount.stopNotSent') {
      this.#onError(error);
      return;
    }
    const title = i18n.global.t(slotNameKey('mountAction'));
    const message = rigErrorText(error) || '';
    useToastStore().showToast({ type: 'error', title, message, autoClose: false });
  }

  /** @param {((error: { code?: string, message?: string }) => void) | null} callback */
  setErrorCallback(callback) {
    this.#onError = callback;
  }

  // --- For the page --------------------------------------------------------------

  /** @returns {boolean} whether a new press has begun */
  move(direction) {
    const mountStore = useMountStore();
    const previous = mountStore.lastDirection;
    if (!mountStore.wsIsConnected || !canMove() || previous === direction) return false;
    this.#endPress();
    mountStore.lastDirection = direction;
    this.#holdTimer = setInterval(() => this.#hold(), HOLD_MS);
    this.#maxPressTimer = setTimeout(() => this.release(), MAX_PRESS_MS);
    // Last: the press is over at once if this cannot be sent, e.g. right after a resume.
    this.#socket.move(direction, previous);
    return true;
  }

  #hold() {
    const mountStore = useMountStore();
    if (!mountStore.wsIsConnected) this.#endPress();
    // A sequence can park the mount while a button is held down.
    else if (!canMove()) this.release();
    else this.#socket.hold(mountStore.lastDirection);
  }

  /** The end of a press, whatever the reason. Does nothing without one. */
  release() {
    const mountStore = useMountStore();
    const direction = mountStore.lastDirection;
    if (!direction) return;
    this.#endPress();
    if (mountStore.wsIsConnected) this.#socket.release(direction);
  }

  /** The stop button */
  stop() {
    const direction = useMountStore().lastDirection;
    this.#endPress();
    this.#socket?.stop(direction);
  }

  /**
   * The Escape key, which closes dialogs too: it must not abort the slew of a sequence. So it only
   * ends a press. The old way on PINS has always sent its stop, which is no more than that there.
   */
  escape() {
    if (this.#socket === legacySocket) this.stop();
    else this.release();
  }

  #endPress() {
    clearInterval(this.#holdTimer);
    clearTimeout(this.#maxPressTimer);
    useMountStore().lastDirection = '';
  }

  // --- The connection ------------------------------------------------------------

  connect() {
    this.#isWanted = true;
    const socket = this.#chooseSocket();
    if (this.#socket && socket !== this.#socket) {
      this.release();
      this.#socket.disconnect();
    }
    // It can still be there because of a stop, see leave().
    if (socket !== mountSocket) mountSocket.disconnect();
    this.#socket = socket;
    if (!socket) return Promise.resolve();
    socket.callbacks = this.#callbacks;
    return socket.connect();
  }

  /** The page is closed. */
  disconnect() {
    mountSocket.leave();
    this.#forget();
  }

  /** The rig is lost or another one is chosen. */
  close() {
    mountSocket.disconnect();
    this.#forget();
  }

  #forget() {
    this.#isWanted = false;
    this.#socket = null;
    // Can be open without a page, see resumeAfterBackground().
    legacySocket.disconnect();
    this.#endPress();
  }

  /** Called in every pass of the polling: the rig has answered, or the mode was changed. */
  settle() {
    if (this.#isWanted && this.#chooseSocket() !== this.#socket) this.connect().catch(() => {});
  }

  #chooseSocket() {
    if (rigConnectionMode() !== 'v3') return legacySocket;
    if (!rigInfo.capabilities) return null;
    return rigInfo.capabilities.manualSlew ? mountSocket : legacySocket;
  }

  /** Whether another rig has to be dialed as well */
  get shouldReconnect() {
    return rigConnectionMode() === 'v3' ? this.#isWanted : legacySocket.shouldReconnect;
  }

  resumeAfterBackground() {
    // The old way opens its socket here even if no page has used it (FEHLERLISTE.md no. 53).
    if (rigConnectionMode() !== 'v3') legacySocket.resumeAfterBackground();
    else if (this.#isWanted) this.#socket?.resumeAfterBackground();
  }
}

const mountSteering = new MountSteering();
export default mountSteering;
