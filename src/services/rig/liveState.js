// The single writer of the live state that comes from the plugin's v3 contract
// (docs/rebuild/CONTRACT.md). Fed by rigClient.js.
import { getUrls } from '@/services/api/core';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { slotForPath } from '@/utils/deviceSlots';
import { forgetMissing, LIST_TOPICS, messagePopups } from './listTopics';
import { connectionMode } from './connectionMode';
import { imageHistory } from './imageHistory';
import { settleSources } from './rigConnections';
import { TopicComparison } from './topicComparison';

const CAMERA = {
  ignore: ['HasBattery'], // the ninaAPI always says false
  onlyInV3: ['TempChangeRunning'], // the ninaAPI for NINA does not have it
  times: { ExposureEndTime: 0 },
  tolerance: { Temperature: 0.5, CoolerPower: 5, Battery: 1 },
};

// How far a value that moves with the sky may be apart, as in the plugin's tools/v3-client.mjs
const HOURS = 0.003; // 10 s of the sky
const DEGREES = 0.1; // the azimuth is faster than the sky, close to the zenith much more
const SECONDS = 10;
const MOUNT_MOVES = {
  RightAscension: HOURS,
  RightAscensionString: HOURS,
  Declination: DEGREES,
  DeclinationString: DEGREES,
  Altitude: DEGREES,
  AltitudeString: DEGREES,
  Azimuth: DEGREES,
  AzimuthString: DEGREES,
  SiderealTime: HOURS,
  SiderealTimeString: HOURS,
  HoursToMeridianString: HOURS,
  TimeToMeridianFlip: HOURS,
  TimeToMeridianFlipString: HOURS,
  'Coordinates.RA': HOURS,
  'Coordinates.RAString': HOURS,
  'Coordinates.RADegrees': DEGREES,
  'Coordinates.Dec': DEGREES,
  'Coordinates.DecString': DEGREES,
};
// Values that start again at 0
const MOUNT_CIRCLES = {
  RightAscension: 24,
  RightAscensionString: 24,
  SiderealTime: 24,
  SiderealTimeString: 24,
  Azimuth: 360,
  AzimuthString: 360,
  'Coordinates.RA': 24,
  'Coordinates.RAString': 24,
  'Coordinates.RADegrees': 360,
};

/**
 * The topics the app takes over. They are named like the `path` in deviceSlots.js, which knows
 * the store field. The value is what the comparison mode has to know, see differences(); the
 * reasons are the places marked "differs" in CONTRACT.md.
 */
export const TOPICS = {
  camera: CAMERA,
  guidecamera: CAMERA,
  mount: {
    // Empty objects in the ninaAPI
    ignore: ['TrackingRate', 'PrimaryAxisRates', 'SecondaryAxisRates'],
    times: {
      UTCDate: SECONDS,
      // v3: when the coordinates were read, ninaAPI: when it was asked
      'Coordinates.DateTime.Now': SECONDS,
      'Coordinates.DateTime.UtcNow': SECONDS,
      'TargetCoordinates.DateTime.Now': SECONDS,
      'TargetCoordinates.DateTime.UtcNow': SECONDS,
    },
    tolerance: MOUNT_MOVES,
    circle: MOUNT_CIRCLES,
    // Two moments of a slew have nothing in common.
    pauseWhile: 'Slewing',
  },
  focuser: {},
  filterwheel: {},
  rotator: {},
  // The ninaAPI does not copy these: always "NaN", false and "Off"
  dome: { ignore: ['Altitude', 'AltitudeDMS', 'ApplicationFollowing', 'FollowingType'] },
  switch: {},
  flatdevice: {},
  weather: {},
  safetymonitor: {},
  guider: {
    leftOut: {
      // On NINA the ninaAPI keeps the last step of a guider that was disconnected.
      LastGuideStep: (ours) => ours.State !== 'Guiding',
      State: (ours) => !ours.Connected,
      RMSError: (ours) => !ours.Connected,
    },
    // Steps can be faster than the topic, so nothing follows from values that never agree.
    movingSamples: Infinity,
  },
};

const infoKeyOf = (topic) => slotForPath(topic).infoKey;

/** 'legacy', 'compare' or 'v3', see connectionMode.js. */
export const rigConnectionMode = () => connectionMode(useSettingsStore().rigConnectionMode);

class LiveState {
  // Topic -> last data. Holds only what is known right now: no failed topic, nothing old.
  #topics = new Map();
  // The same for the topics in LIST_TOPICS. Unlike the devices they stay while only the socket is
  // gone: the state is read meanwhile, and nobody else would deliver them in between.
  #lists = new Map();
  // Whether the rig has said by now if it delivers v3
  #hasAnswered = false;
  // Who waits for that, see untilAnswered()
  #waiting = new Set();
  // The devices whose topic v3 reports as failed right now
  #failed = new Set();
  // Topic -> its error as logged, so a state read every 2 s does not repeat it
  #errors = new Map();
  // Whether the plugin delivers at all; #topics can be empty while it does
  #isConnected = false;
  #comparison = new TopicComparison();
  #capabilities = {};
  // Address of the rig that takes commands over v3. Outlives an outage and the background: a stop has
  // to reach the plugin that knows what is running.
  #commandUrl = null;

  /** The session of the plugin that delivers or did so last, null before. */
  session = null;

  /** The complete state. A topic that is not in it is not known. */
  replace({ session, topics, capabilities = {} }) {
    this.#isConnected = true;
    this.#capabilities = capabilities;
    this.#commandUrl = null;
    this.session = session;
    this.#topics.clear();
    this.#lists.clear();
    this.#failed.clear();
    for (const [topic, data] of Object.entries(topics)) this.#set(topic, data);
    this.#tryList('messages', () => messagePopups.startSession(session, topics.messages));
    imageHistory.startState(session);
    this.publish();
    this.#noteAnswer();
  }

  /** The new content of one topic. */
  change(topic, data) {
    this.#set(topic, data);
    this.#publishTopic(topic);
    if (LIST_TOPICS[topic]) this.#settle();
  }

  /** A one-time event: something happened, whatever the topic says now. */
  happened(topic, type, data) {
    if (topic !== 'images' || type !== 'saved' || !this.delivered(topic)) return;
    this.#tryList(topic, () => imageHistory.saved(data));
    if (!this.#lists.has(topic)) this.#settle();
  }

  /**
   * What cannot be converted must not take the other topics along: this one counts as failed, and
   * the old way delivers it.
   * @returns {boolean} whether it worked
   */
  #tryList(topic, action) {
    const key = `write ${topic}`;
    try {
      action();
      return true;
    } catch (error) {
      if (this.#errors.get(key) !== error.message) {
        console.error(`[Rig] topic ${topic} cannot be shown:`, error);
      }
      this.#errors.set(key, error.message);
      this.#lists.delete(topic);
      return false;
    }
  }

  #set(topic, data) {
    if ((!TOPICS[topic] && !LIST_TOPICS[topic]) || !data) return;
    const known = LIST_TOPICS[topic] ? this.#lists : this.#topics;
    if (data.error) {
      // Unknown, not disconnected: the store keeps its value and the polling takes over.
      const text = `${data.error.code} ${data.error.message}`;
      if (this.#errors.get(topic) !== text) console.warn(`[Rig] topic ${topic} failed: ${text}`);
      this.#errors.set(topic, text);
      known.delete(topic);
      this.#failed.add(topic);
    } else {
      this.#errors.delete(topic);
      this.#failed.delete(topic);
      known.set(topic, data);
      // A plugin without jobs has no commands either.
      if (topic === 'jobs') this.#commandUrl = getUrls().API_URL;
    }
  }

  /** The socket is gone, the state will be read instead. */
  suspend() {
    this.#isConnected = false;
    this.#topics.clear();
  }

  /**
   * The rig does not deliver, or not any more: from here on the old ways do everything.
   * @param {{ hasNoV3?: boolean }} [reason] it has said that it does not know v3
   */
  release({ hasNoV3 = false } = {}) {
    if (hasNoV3) this.#commandUrl = null;
    this.suspend();
    this.#lists.clear();
    this.#noteAnswer();
    this.#settle();
  }

  #noteAnswer() {
    this.#hasAnswered = true;
    for (const goOn of this.#waiting) goOn();
  }

  /** Waits until the rig has said whether it delivers v3, but no longer than `ms`. */
  async untilAnswered(ms) {
    if (this.#hasAnswered) return;
    let goOn;
    let timer;
    await new Promise((resolve) => {
      goOn = resolve;
      this.#waiting.add(goOn);
      timer = setTimeout(resolve, ms);
    });
    clearTimeout(timer);
    this.#waiting.delete(goOn);
  }

  /** The connection was closed on purpose, or it is another rig: it has to be asked again. */
  forget() {
    this.suspend();
    this.#failed.clear();
    this.#lists.clear();
    imageHistory.forget();
    this.#hasAnswered = false;
    this.session = null;
    this.#settle();
  }

  #settle() {
    settleSources();
    forgetMissing((topic) => this.delivered(topic) !== undefined);
  }

  /**
   * Who delivers a topic of LIST_TOPICS: 'v3' or 'old', or 'pending' until the rig has said
   * whether it can, so that nothing is opened just to be closed again.
   */
  sourceOf(topic) {
    if (rigConnectionMode() !== 'v3') return 'old';
    if (this.#lists.has(topic)) return 'v3';
    return this.#hasAnswered ? 'old' : 'pending';
  }

  /** The content of such a topic if v3 delivers it, for stores that load what is not in it. */
  delivered(topic) {
    return this.sourceOf(topic) === 'v3' ? this.#lists.get(topic) : undefined;
  }

  /** A notification the hub of PINS has shown, so v3 does not show it again. */
  noteShown(notification) {
    messagePopups.noteShown(notification);
  }

  /** Whether the topics are up to date right now, through the socket or by reading the state. */
  get isDelivering() {
    return this.#isConnected;
  }

  /** Whether the commands of this device go to v3. */
  takesCommands(topic) {
    if (rigConnectionMode() !== 'v3' || this.#commandUrl !== getUrls().API_URL) return false;
    return topic !== 'guidecamera' || this.#capabilities.guideCamera === true;
  }

  /** Whether v3 was given up, so that reading over it leads nowhere. */
  get isGivenUp() {
    return this.sourceOf('jobs') === 'old';
  }

  /** Whether v3 cannot say anything about this device, but the ninaAPI may. */
  isUnreadable(topic) {
    return this.isGivenUp || this.#failed.has(topic);
  }

  /** The same for a store field. */
  hasFailed(infoKey) {
    return [...this.#failed].some((topic) => TOPICS[topic] && infoKeyOf(topic) === infoKey);
  }

  /** Whether a device is connected, undefined if v3 does not say it right now. */
  isDeviceConnected(topic) {
    return rigConnectionMode() === 'v3' ? this.#topics.get(topic)?.Connected : undefined;
  }

  /** Whether v3 delivers this store field, so nobody else may ask for it or write it. */
  owns(infoKey) {
    // The only one of them that is not about a device
    if (infoKey === 'focuserAfInfo') return this.sourceOf('autofocus') === 'v3';
    if (this.#topics.size === 0 || rigConnectionMode() !== 'v3') return false;
    return [...this.#topics.keys()].some((topic) => infoKeyOf(topic) === infoKey);
  }

  /**
   * Writes the known topics into the store. Whether a device is connected is a store field of its
   * own, which processEventHistory() keeps: the info is written only while it is set. The poll cycle
   * calls this too, for a device whose field changed after its topic had arrived.
   */
  publish() {
    for (const topic of [...this.#topics.keys(), ...this.#lists.keys()]) this.#publishTopic(topic);
    // Only now it is certain what v3 delivers.
    this.#settle();
  }

  #publishTopic(topic) {
    if (rigConnectionMode() !== 'v3') return;
    if (this.#lists.has(topic)) {
      const isWritten = this.#tryList(topic, () => LIST_TOPICS[topic](this.#lists.get(topic)));
      if (isWritten) this.#errors.delete(`write ${topic}`);
    }
    const data = this.#topics.get(topic);
    if (!data) return;
    const store = apiStore();
    const { infoKey, connectedKey } = slotForPath(topic);
    if (store[connectedKey] !== data.Connected) store.refreshConnections();
    if (store[connectedKey]) store.writeInfo(infoKey, data);
  }

  /**
   * Comparison mode: one sample per poll cycle.
   * @param {Record<string, object>} responses what fetchDeviceInfos() got, { cameraResponse, ... };
   *   a device that was not asked because it counts as disconnected is missing
   */
  compare(responses) {
    if (rigConnectionMode() !== 'compare') return;
    for (const [topic, rules] of Object.entries(TOPICS)) {
      const ours = this.#topics.get(topic);
      const answer = responses[infoKeyOf(topic).replace(/Info$/, 'Response')];
      // Neither side has it, e.g. the guide camera on NINA: nothing is missing.
      if (!ours && !answer) continue;
      if (!this.#isConnected) {
        this.#comparison.skip(topic, 'v3 not connected');
      } else if (!ours) {
        this.#comparison.skip(topic, 'topic missing or failed');
      } else if (!answer) {
        this.#comparison.sampleDisconnected(topic, ours);
      } else if (!answer.Success || !answer.Response) {
        this.#comparison.skip(topic, 'polling failed');
      } else {
        this.#comparison.sample(topic, ours, answer.Response, rules);
      }
    }
    this.#comparison.summarizeIfDue();
  }

  /** The rig, the app or the backend goes away: logs what was compared and starts afresh. */
  finishComparison() {
    this.#comparison.finish();
  }
}

const liveState = new LiveState();
export default liveState;
