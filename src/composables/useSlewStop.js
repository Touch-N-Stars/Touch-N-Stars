import { computed, onScopeDispose, ref, watch } from 'vue';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { useMountStore } from '@/store/mountStore';
import { useSequenceStore } from '@/store/sequenceStore';

// The button appears on its own, possibly right under a finger that was aiming at something else.
export const STRAY_TAP_MS = 500;
// The polled mount state still says "slewing" for a moment after a direction button was released.
export const JOG_SETTLE_MS = 3000;

/**
 * The stop button that is on every page while the mount slews. It stays away while a direction
 * button is held: letting go stops that move, and the layout must not shift under the finger.
 * A mount that keeps moving after the release gets the button.
 */
export function useSlewStop() {
  const store = apiStore();
  const framingStore = useFramingStore();
  const mountStore = useMountStore();
  const sequenceStore = useSequenceStore();

  const jogging = ref(Boolean(mountStore.lastDirection));
  let jogTimer = null;
  watch(
    () => mountStore.lastDirection,
    (direction) => {
      clearTimeout(jogTimer);
      if (direction) jogging.value = true;
      else jogTimer = setTimeout(() => (jogging.value = false), JOG_SETTLE_MS);
    }
  );
  onScopeDispose(() => clearTimeout(jogTimer));

  const visible = computed(() => store.mountIsSlewing && !jogging.value);
  const stopsSequence = computed(() => sequenceStore.sequenceRunning);

  let shownAt = 0;
  watch(visible, (isVisible) => isVisible && (shownAt = Date.now()), { immediate: true });

  const stopping = ref(false);

  // Never blocked while a stop is under way: a second tap has to get through as well.
  // Resolves to false for a tap that was ignored.
  async function stop() {
    if (Date.now() - shownAt < STRAY_TAP_MS) return false;
    stopping.value = true;
    try {
      // Sent together, sequence first: with the slew alone stopped, the sequence would go on to
      // its next step and could slew again.
      const stops = stopsSequence.value ? [sequenceStore.stopSequence()] : [];
      stops.push(framingStore.slewStop());
      await Promise.allSettled(stops);
      await store.refreshDeviceInfo('mount');
      return true;
    } finally {
      stopping.value = false;
    }
  }

  return { visible, stopsSequence, stopping, stop };
}
