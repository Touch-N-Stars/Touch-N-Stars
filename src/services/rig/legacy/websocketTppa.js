import { apiStore } from '@/store/store';
import { ReconnectingWebSocket } from '@/utils/reconnectingWebSocket';
import { ninaSocketUrl } from './ninaSocketUrl';

/**
 * TPPA alignment WebSocket. Thin adapter over ReconnectingWebSocket so the
 * reconnect lifecycle (backoff, dedup, generation guard, cancelable timers,
 * idle recheck while unreachable) is shared with the other sockets.
 *
 * App-scoped: the socket survives page navigation. TppaPage only nulls the
 * callbacks on unmount; only store.clearAllStates() / disconnect() closes it.
 */
class WebSocketTppaService {
  constructor() {
    this.statusCallback = null;
    this.messageCallback = null;
    // Extra subscribers besides the TPPA page (e.g. the AAPA plugin's one-button flow).
    this.messageListeners = new Set();
    // Whether somebody has asked for it. shouldReconnect is true before that, too.
    this.isWanted = false;

    this._rws = new ReconnectingWebSocket({
      name: 'TPPA',
      getUrl: () => ninaSocketUrl('tppa'),
      // Gate on the raw reachability inputs, not the composite isBackendReachable
      // (which itself includes isWebSocketConnected and would create a cycle).
      canReconnect: () => {
        const store = apiStore();
        return store.isApiConnected && store.isTnsPluginConnected;
      },
      onStatus: (status) => {
        if (!this.statusCallback) return;
        // Preserve the exact strings TppaPage compares against.
        if (status === 'open') this.statusCallback('connected');
        else if (status === 'closed') this.statusCallback('Closed');
        else if (status === 'error') this.statusCallback('Error: TPPA websocket error');
      },
      onMessage: (message) => {
        if (this.messageCallback) this.messageCallback(message);
        for (const listener of this.messageListeners) listener(message);
      },
    });
  }

  setStatusCallback(callback) {
    this.statusCallback = callback;
  }

  setMessageCallback(callback) {
    this.messageCallback = callback;
  }

  /** @returns {() => void} unsubscribe */
  addMessageListener(listener) {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  isOpen() {
    return this._rws.isOpen();
  }

  get shouldReconnect() {
    return this._rws.shouldReconnect;
  }

  connect() {
    this.isWanted = true;
    return this._rws.connect();
  }

  disconnect() {
    this.isWanted = false;
    this._rws.disconnect();
  }

  resumeAfterBackground() {
    this._rws.resumeReconnect();
  }

  sendMessage(message) {
    return this._rws.send(message);
  }
}

const websocketService = new WebSocketTppaService();
export default websocketService;
