// The list of saved images while v3 delivers: v3 tells about every new image, the list itself is still
// that of the ninaAPI. It is read once and again whenever an image may have been missed. Only
// liveState.js and rigConnections.js call this.
//
// The position in the list is the address of the thumbnail. So an image is added here only when the
// list is known to hold all before it, and what a list lacks is never filled in: it is read again.
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { isSameImage } from '@/utils/imageHistoryUtils';
import { toHistoryEntry } from './oldShapes';

// The ninaAPI notes an image only after its thumbnail is written, one after the other, so it can be
// several behind. How long its list may stand still before it counts as complete although images are
// missing: it has never got them then, so they have no position and stay out. Should they come after
// all, the pictures of the later ones are wrong until the list is read the next time, e.g. when the
// app is opened again.
const LIST_STUCK_MS = 20000;

class ImageHistory {
  #session = null;
  // Number of the newest image in the list, null while the list has to be read
  #number = null;
  // The topic as delivered last
  #topic = { count: 0 };
  // A complete state has arrived: events before it may have been missed.
  #isToCheck = false;
  // The running request. Another one, or null, means that its answer is no longer wanted.
  #request = null;
  // What was saved while there was no complete list
  #arrived = [];
  // The last list that lacked something: { length, since }
  #lagging = null;

  /** With every complete state, before show(). */
  startState(session) {
    if (session !== this.#session) this.forget();
    this.#session = session;
    this.#isToCheck = true;
  }

  /** From here on images can be missed, or somebody else keeps the list. */
  forget() {
    this.#number = null;
    this.#request = null;
    this.#arrived = [];
    this.#lagging = null;
  }

  /** The topic, also again in every pass of the polling: that is when the list is read again. */
  show(topic) {
    this.#topic = topic;
    // Others empty it, e.g. when the rig was lost.
    if (!Array.isArray(apiStore().imageHistoryInfo)) this.#number = null;
    // While it is being read it cannot be compared yet: the next pass does.
    if (this.#isToCheck && this.#number !== null) {
      this.#isToCheck = false;
      if (topic.count !== this.#number) this.#number = null;
    }
    if (this.#number === null && !this.#request) this.#read();
  }

  /** The event for one image. */
  saved(image) {
    if (this.#number === null) {
      this.#arrived.push(image);
      return;
    }
    // The state had it already.
    if (image.number <= this.#number) return;
    const store = apiStore();
    // Only the list tells whether this ninaAPI can delete images, see useImageHistoryDelete.js. That
    // is known from its first entry.
    const isFirst = !store.imageHistoryInfo?.length;
    if (image.number !== this.#number + 1 || isFirst) {
      this.#number = null;
      this.#arrived = [image];
      this.#read();
      return;
    }
    this.#number = image.number;
    // The list can have been read a moment after this image was saved.
    if (store.imageHistoryInfo.some((entry) => isSameImage(entry, image))) return;
    store.imageHistoryInfo = [...store.imageHistoryInfo, toHistoryEntry(image, store.isPINS)];
  }

  async #read() {
    const request = {};
    this.#request = request;
    const { count, last } = this.#topic;
    let entries = null;
    try {
      const answer = await apiService.imageHistoryAll();
      if (answer?.Success) entries = answer.Response;
    } catch (error) {
      console.warn('[Rig] the image history cannot be read:', error.message);
    }
    if (request !== this.#request) return;
    this.#request = null;
    if (!Array.isArray(entries)) return;
    apiStore().imageHistoryInfo = entries;
    const expected = last?.number ? [last, ...this.#arrived] : this.#arrived;
    const newest = Math.max(count, ...expected.map(({ number }) => number));
    if (this.#isLagging(entries, expected, newest)) return;
    this.#number = newest;
    this.#arrived = [];
    this.#lagging = null;
  }

  #isLagging(entries, expected, newest) {
    const { length } = entries;
    // It can have more than v3 counts, from before the plugin was there, but never less.
    const isComplete =
      length >= newest &&
      expected.every((image) => entries.some((entry) => isSameImage(entry, image)));
    if (isComplete) return false;
    if (this.#lagging?.length !== length) this.#lagging = { length, since: Date.now() };
    return Date.now() - this.#lagging.since < LIST_STUCK_MS;
  }
}

export const imageHistory = new ImageHistory();
