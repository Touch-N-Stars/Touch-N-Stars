import { onBeforeUnmount, ref, watch } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { coverReached, coverState } from '@/utils/flatPanel';
import { wait } from '@/utils/utils';

const CHECK_INTERVAL_MS = 1000;
// Motor covers take up to half a minute, and N.I.N.A. reads the panel only every 2 s
const MAX_CHECKS = 60;

/**
 * Opens and closes the cover of a flat panel. N.I.N.A. answers at once and reports no movement, so
 * a command stays pending until the cover is where it should be.
 */
export function useFlatCover() {
  const store = apiStore();
  /** 'open' or 'close' while the cover is on its way */
  const pending = ref(null);
  /** The command the cover never followed */
  const unanswered = ref(null);
  let unmounted = false;
  onBeforeUnmount(() => (unmounted = true));

  watch(
    () => store.flatdeviceInfo,
    (panel) => {
      if (unanswered.value && coverReached(unanswered.value, panel)) unanswered.value = null;
    }
  );

  async function move(action) {
    if (pending.value) return;
    pending.value = action;
    unanswered.value = null;
    const before = coverState(store.flatdeviceInfo);
    try {
      const response = await apiService.flatdeviceSetCover(action === 'close');
      if (reportBackendRefusal(response, 'components.backendErrors.flatCover')) return;
      // Canceled on app resume: says nothing about the cover
      if (!response?.Success) return;
      for (let check = 0; check < MAX_CHECKS; check++) {
        await store.refreshDeviceInfo('flatdevice');
        if (unmounted || !store.flatdeviceInfo.Connected) return;
        if (coverReached(action, store.flatdeviceInfo)) return;
        // The page shows the error itself; one from before the command may still clear
        if (before !== 'error' && coverState(store.flatdeviceInfo) === 'error') return;
        await wait(CHECK_INTERVAL_MS);
        if (unmounted) return;
      }
      unanswered.value = action;
    } finally {
      pending.value = null;
    }
  }

  return { pending, unanswered, move };
}
