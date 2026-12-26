// The list of saved images while v3 delivers. It is read once, v3 tells about every new image, and it
// is read again whenever an image may have been missed or one was renamed or deleted. And the picture
// NINA has shown last. Only liveState.js and rigConnections.js call this.
//
// The places in the list stay as they are for a whole session: views and caches go by them. So an
// image that was deleted stays and is marked, as the ninaAPI of PINS does it.
import apiService from '@/services/apiService';
import { useImagetStore } from '@/store/imageStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { apiStore } from '@/store/store';
import { toHistoryEntry } from './oldShapes';

// How often a picture NINA has shown is asked for before it is given up
const PREPARED_TRIES = 3;

const newestOf = (images) => Math.max(0, ...images.map(({ number }) => number ?? 0));

/** The list as read, with what was in the one before and is not any more marked as deleted. */
function mergeEntries(before, entries, session) {
  const ids = new Set(entries.map(({ Id }) => Id));
  const isOfSession = ({ Id, fromV3 }) => fromV3 && Id.startsWith(`${session}-`);
  const gone = (before ?? [])
    .filter((entry) => !ids.has(entry.Id) && isOfSession(entry))
    .map((entry) => ({ ...entry, IsDeleted: true }));
  return gone.length === 0 ? entries : [...entries, ...gone].sort((a, b) => a.number - b.number);
}

class ImageHistory {
  #session = null;
  // Number of the newest image in the list, null while the list has to be read
  #number = null;
  // That of the topic when the list was read
  #revision = undefined;
  // The topic as delivered last
  #topic = { count: 0 };
  // A complete state has arrived: events before it may have been missed.
  #isToCheck = false;
  // The running request. Another one, or null, means that its answer is no longer wanted.
  #request = null;
  // What was saved while the list was being read
  #arrived = [];
  // The picture that was asked for last: { id, tries, isLoading }
  #prepared = null;
  // The ids of the images by their place in the list, null while somebody else keeps it
  #places = null;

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
    this.#prepared = null;
    if (this.#places) this.#forgetPlaces();
    this.#places = null;
  }

  /** The places in the list mean other images now. */
  #forgetPlaces() {
    useImagetStore().forgetHistoryPictures();
    useSequenceStore().clearImageTargetNames();
  }

  /** The topic, also again in every pass of the polling: that is when the list is read again. */
  show(topic) {
    this.#topic = topic;
    this.#showPrepared();
    // Others empty it, e.g. when the rig was lost.
    if (!Array.isArray(apiStore().imageHistoryInfo)) this.#number = null;
    if (topic.revision !== this.#revision) this.#number = null;
    // While it is being read it cannot be compared yet: the next pass does.
    if (this.#isToCheck && this.#number !== null) {
      this.#isToCheck = false;
      if (topic.count > this.#number) this.#number = null;
    }
    if (this.#number === null && !this.#request) this.#read();
  }

  /** Asks for the picture, and again with the next passes if it did not arrive. */
  async #showPrepared() {
    const id = this.#topic.prepared?.id;
    // The size it is asked for depends on the profile.
    if (!id || apiStore().profileStatus !== 'ready') return;
    if (this.#prepared?.id !== id) this.#prepared = { id, tries: 0, isLoading: false };
    const prepared = this.#prepared;
    if (prepared.isLoading || prepared.tries >= PREPARED_TRIES) return;
    const imageStore = useImagetStore();
    if (prepared.tries > 0) {
      const isShown = imageStore.preparedImageFingerprint?.startsWith(`${id}|`);
      if (isShown || imageStore.isImageFetching) return;
    }
    prepared.tries++;
    prepared.isLoading = true;
    await imageStore.refreshImageIfChanged();
    prepared.isLoading = false;
  }

  /** The event for one image. */
  saved(image) {
    if (this.#number === null) {
      this.#arrived.push(image);
      return;
    }
    // The list had it already.
    if (image.number <= this.#number) return;
    if (image.number !== this.#number + 1) {
      this.#number = null;
      this.#arrived = [image];
      this.#read();
      return;
    }
    this.#number = image.number;
    const store = apiStore();
    const entry = this.#toEntry(image);
    this.#places.push(entry.Id);
    store.imageHistoryInfo = [...store.imageHistoryInfo, entry];
  }

  #toEntry(image) {
    return toHistoryEntry(image, apiStore().isPINS, this.#session);
  }

  async #read() {
    const request = {};
    this.#request = request;
    const { count, revision } = this.#topic;
    const answer = await apiService.imageHistoryAll().catch(() => null);
    if (request !== this.#request) return;
    this.#request = null;
    // The next pass asks again.
    if (!answer?.Success || !Array.isArray(answer.Response)) return;
    const store = apiStore();
    const read = newestOf(answer.Response);
    // Saved after the rig had put the list together
    const later = this.#arrived.filter(({ number }) => number > read);
    const entries = [...answer.Response, ...later.map((image) => this.#toEntry(image))];
    const list = mergeEntries(store.imageHistoryInfo, entries, this.#session);
    // What was deleted before the list was lost is no longer known, the others have moved up.
    if (!this.#places || this.#places.some((id, place) => list[place]?.Id !== id)) {
      this.#forgetPlaces();
    }
    this.#places = list.map(({ Id }) => Id);
    store.imageHistoryInfo = list;
    this.#number = Math.max(count, newestOf(entries));
    this.#revision = revision;
    this.#arrived = [];
  }
}

export const imageHistory = new ImageHistory();
