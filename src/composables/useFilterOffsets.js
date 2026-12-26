import { ref, watch } from 'vue';
import { useFilterOffsetStatus } from '@/composables/useFilterOffsetStatus';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';

const ERROR_KEY = 'plugins.filterOffset.errorLabel';

/** The measurement of the filter offsets with its result and its commands. */
export function useFilterOffsets() {
  const store = apiStore();
  const measurement = useFilterOffsetStatus();
  const { status, refresh } = measurement;
  const busy = ref(false);
  const result = ref(null);

  // The measurements tell one run from the next, which another client may have started meanwhile
  const resultKey = () =>
    status.value?.State === 'PendingResult'
      ? JSON.stringify(status.value.Measurements ?? [])
      : null;
  let shown = null;
  watch(status, async () => {
    const key = resultKey();
    if (key !== shown) result.value = null;
    shown = key;
    if (key === null || result.value) return;
    const response = await apiService.filterOffsetResult();
    // The run may be another one by now; the next status asks again after a failure
    if (response?.Success && key === resultKey() && !result.value) result.value = response.Response;
  });

  async function send(command, titleKey = ERROR_KEY) {
    if (busy.value) return;
    busy.value = true;
    try {
      const response = await command();
      reportBackendRefusal(response, titleKey);
      await Promise.all([refresh(), store.fetchProfilInfos()]);
    } finally {
      busy.value = false;
    }
  }

  return {
    ...measurement,
    result,
    busy,
    start: (loops, positions) => send(() => apiService.filterOffsetStart(loops, positions)),
    apply: (position) =>
      send(() => apiService.filterOffsetApply(position), 'plugins.filterOffset.applyFailed'),
    discard: () => send(() => apiService.filterOffsetDiscard()),
    /** Never waits for another command */
    async stop() {
      reportBackendRefusal(await apiService.filterOffsetStop(), ERROR_KEY);
      await refresh();
    },
  };
}
