// Livestack over the v3 contract: the topic `livestack` and its commands, see "Topic `livestack`"
// and "Livestack commands" in docs/rebuild/CONTRACT.md. The commands answer like those of the
// ninaAPI, and what changes in the topic is told like the STACK events of its socket.
import { finish, start } from './commandRunner';
import liveState from './liveState';
import { readRigPicture } from './rigCommands';

const stacksOf = (topic) =>
  (topic?.targets ?? []).flatMap(({ target, stacks }) =>
    stacks.map((stack) => ({ ...stack, target }))
  );
const keyOf = ({ target, filter }) => `${filter}|${target}`;

/** What the page calls the states: everything but these two is shown as "please wait". */
const toStatus = ({ state }) => (state === 'notAvailable' ? 'stopped' : state);

class LivestackTopic {
  #topic = null;
  #listeners = new Set();

  /** @returns {() => void} unsubscribe */
  addListener(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Whether it is told here. Otherwise the socket of the ninaAPI does it. */
  isDelivered() {
    return liveState.sourceOf('livestack') === 'v3';
  }

  /** Called again with the same content in every poll pass. */
  show(topic) {
    if (topic === this.#topic) return;
    const before = this.#topic;
    this.#topic = topic;
    if (before && this.#listeners.size > 0) this.#tell(before, topic);
  }

  #tell(before, now) {
    if (toStatus(before) !== toStatus(now)) {
      this.#emit({ Event: 'STACK-STATUS', Status: toStatus(now) });
    }
    const [old, stacks] = [before, now].map((topic) => stacksOf(topic));
    if (old.length > 0 && stacks.length === 0) {
      this.#emit({ Event: 'STACK-RESET' });
      return;
    }
    const known = new Map(old.map((stack) => [keyOf(stack), stack]));
    const left = new Set(stacks.map(keyOf));
    // A stack without a picture is not offered yet.
    const isNew = (stack) => stack.imageId && known.get(keyOf(stack))?.imageId !== stack.imageId;
    const isCreated = ({ isColor, ...stack }) => isColor && !known.has(keyOf(stack));
    if (stacks.some(isCreated)) this.#emit({ Event: 'STACK-RGB-CREATED' });
    // Something is gone, such as a color combination: the list has to be read again.
    if (old.some((stack) => !left.has(keyOf(stack)))) this.#emit({ Event: 'STACK-RGB-REMOVED' });
    for (const { target, filter } of stacks.filter(isNew)) {
      this.#emit({ Event: 'STACK-UPDATED', Target: target, Filter: filter });
    }
  }

  #emit(Response) {
    for (const listener of this.#listeners) {
      listener({ Type: 'Socket', Success: true, StatusCode: 200, Response });
    }
  }
}

export const livestackTopic = new LivestackTopic();

const delivered = () => liveState.delivered('livestack');
const findStack = ({ target, filter }) =>
  stacksOf(delivered()).find((stack) => stack.target === target && stack.filter === filter);

/** Carries it out over v3 only if the rig delivers the topic, else it goes the old way. */
const withTopic = (work) => (values) => delivered() && (async () => work(values, delivered()));

export const livestackCommands = {
  start: withTopic(() => start('livestack/start')),
  stop: withTopic(() => start('livestack/stop')),
  // The answer has to mean that they are gone.
  reset: withTopic(async () => {
    await finish('livestack/reset');
  }),
  status: withTopic((_, topic) => toStatus(topic)),
  available: withTopic((_, topic) =>
    stacksOf(topic)
      .filter(({ imageId }) => imageId)
      .map(({ target, filter }) => ({ Target: target, Filter: filter }))
  ),
  info: withTopic((values) => {
    const { isColor, count, redCount, greenCount, blueCount } = findStack(values) ?? {};
    return isColor
      ? {
          IsMonochrome: false,
          RedStackCount: redCount,
          GreenStackCount: greenCount,
          BlueStackCount: blueCount,
        }
      : { IsMonochrome: true, StackCount: count };
  }),
  'rgb-available': withTopic((_, { targets }) =>
    targets.map(({ target, stacks, suggested }) => ({
      Target: target,
      Filters: stacks.filter(({ isColor }) => !isColor).map(({ filter }) => filter),
      HasRgb: stacks.some(({ isColor }) => isColor),
      SuggestedRed: suggested?.red ?? null,
      SuggestedGreen: suggested?.green ?? null,
      SuggestedBlue: suggested?.blue ?? null,
    }))
  ),
  'rgb-create': withTopic(async (channels) => {
    await finish('livestack/combine', channels);
  }),
  'rgb-delete': withTopic(async (body) => {
    await finish('livestack/remove-combination', body, { type: 'livestack.removeCombination' });
  }),
};

/** The picture of a stack as it is now, answered like by axios. */
export function livestackPicture({ target, filter, ...size }, toSize) {
  const { imageId } = findStack({ target, filter }) ?? {};
  return (
    imageId &&
    (async () => ({
      status: 200,
      data: await readRigPicture(imageId, toSize(size), 'livestack/images'),
    }))
  );
}
