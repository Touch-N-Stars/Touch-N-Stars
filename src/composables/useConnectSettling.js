import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { apiStore } from '@/store/store';

// The polled state follows a connect by some seconds. Until then the button must not offer it
// again: N.I.N.A. disconnects a connected device before it connects it once more.
const STATE_LAG_MS = 20000;

/** @param {() => boolean} isConnected the polled state of the device */
export function useConnectSettling(isConnected) {
  const store = apiStore();
  const waiting = ref(false);
  let timer = null;

  function stop() {
    clearTimeout(timer);
    waiting.value = false;
  }

  /** The backend says the device is connected now. */
  function settle() {
    if (isConnected()) return;
    // The next poll asks for the events at once instead of within 15 s
    store.lastEventHistoryFetch = 0;
    clearTimeout(timer);
    waiting.value = true;
    timer = setTimeout(stop, STATE_LAG_MS);
  }

  watch(isConnected, stop);
  onBeforeUnmount(() => clearTimeout(timer));

  return { settling: computed(() => waiting.value), settle };
}
