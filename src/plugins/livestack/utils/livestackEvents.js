import { events, livestack } from '@/services/rig/rigConnections';

/**
 * Hears what happens to the stacks: over v3 where the rig delivers the topic, else over the socket
 * of the ninaAPI.
 * @param {string[]} eventTypes what that socket has to be asked for
 * @returns {() => void} stop listening
 */
export function listenToLivestack(eventTypes, listener) {
  const removers = [
    livestack.addListener(listener),
    events.addMessageListener((message) => {
      if (!livestack.isDelivered()) listener(message);
    }),
  ];
  eventTypes.forEach((type) => events.subscribe(type));
  return () => removers.forEach((remove) => remove());
}
