import { onMounted, ref, watch } from 'vue';
import apiService from '@/services/apiService';
import { usePolling } from '@/composables/usePolling';
import { useHocusFocusStore } from '@/store/hocusFocusStore';
import { apiStore } from '@/store/store';
import { runFromReport } from '@/utils/autofocusReport';

/**
 * The last autofocus run that found a focus, with its curve, as Hocus Focus hands it out. Hocus
 * Focus only knows the newest run since the backend started: before the first one, and after one that
 * was cancelled, the report N.I.N.A. keeps on disk stands in.
 */
export function useLastAutofocusRun() {
  const store = apiStore();
  const hfStore = useHocusFocusStore();
  const run = ref(null);
  const loaded = ref(false);

  async function refresh() {
    // PINS only (see hocusFocusStore.available): the view reads HocusFocus v4 internals.
    if (hfStore.available === null) await hfStore.checkAvailability();
    // The advice judges the same response, so no second request is needed.
    const hfRun = hfStore.available ? await hfStore.loadLastRun() : null;
    const completed = !hfRun?.InProgress && typeof hfRun?.FinalFocuserPosition === 'number';
    if (hfRun?.IsActiveAutoFocuser && completed) {
      run.value = hfRun;
    } else {
      const response = await apiService.focuserLastAf();
      // Unreachable for a moment: what is shown still holds
      if (response?.Success) run.value = runFromReport(response.Response);
    }
    loaded.value = true;
  }

  usePolling(refresh, 15000, { immediate: false });
  onMounted(refresh);
  watch(
    () => store.focuserAfInfo?.autofocus_running,
    (running, wasRunning) => {
      if (wasRunning && !running) refresh();
    }
  );

  return { run, loaded, refresh };
}
