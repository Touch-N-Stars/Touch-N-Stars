// The polar alignment (TPPA) for the pages: over v3 if the rig delivers the topic `tppa`, else over
// the socket of the ninaAPI. rigConnections.js changes the way with useV3() and useOld().
//
// App-scoped: it survives page navigation. A page only takes its callbacks away.
import old from './legacy/websocketTppa';
import v3 from './tppaOverV3';

class TppaConnection {
  // Whether somebody has asked for it
  isWanted = false;
  #way = old;

  // Only one of the two is open at a time.
  setStatusCallback(callback) {
    old.setStatusCallback(callback);
    v3.setStatusCallback(callback);
  }

  /**
   * @param {(message: object) => void} listener
   * @param {object} [options]
   * @param {boolean} [options.replay] tell a new listener where the alignment stands; only v3 knows it
   * @returns {() => void} unsubscribe
   */
  addMessageListener(listener, options) {
    const removers = [old.addMessageListener(listener), v3.addMessageListener(listener, options)];
    return () => removers.forEach((remove) => remove());
  }

  isOpen() {
    return this.#way.isOpen();
  }

  get shouldReconnect() {
    return this.#way === v3 ? this.isWanted : old.shouldReconnect;
  }

  connect() {
    this.isWanted = true;
    return this.#way.connect();
  }

  disconnect() {
    this.isWanted = false;
    old.disconnect();
    v3.disconnect();
  }

  resumeAfterBackground() {
    if (this.#way === old) old.resumeAfterBackground();
  }

  sendMessage(message) {
    return this.#way.sendMessage(message);
  }

  useV3() {
    old.disconnect();
    this.#way = v3;
    if (this.isWanted) v3.connect();
  }

  useOld() {
    v3.disconnect();
    this.#way = old;
    if (this.isWanted) old.connect().catch(() => {});
  }
}

const tppa = new TppaConnection();
export default tppa;
