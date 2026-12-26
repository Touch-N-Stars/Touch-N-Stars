import { computed, ref, watch } from 'vue';
import { usePolling } from '@/composables/usePolling';
import apiService from '@/services/apiService';
import { useSettingsStore } from '@/store/settingsStore';
import { isMeasurementActive } from '@/utils/filterOffsets';

const INTERVAL_MS = 2000;

/**
 * What the measurement of the filter offsets is doing. It runs in the plugin, so it goes on while
 * no page is open. `status` is null until the backend has answered.
 */
export function useFilterOffsetStatus() {
  const settingsStore = useSettingsStore();
  const status = ref(null);
  /** The plugin is too old to know the measurement */
  const unavailable = ref(false);

  async function refresh() {
    const rig = settingsStore.selectedInstanceId;
    const response = await apiService.filterOffsetStatus();
    if (rig !== settingsStore.selectedInstanceId) return;
    if (response?.Success) {
      status.value = response.Response;
      unavailable.value = false;
    } else if (response?.StatusCode === 404) {
      status.value = null;
      unavailable.value = true;
    }
  }

  watch(
    () => settingsStore.selectedInstanceId,
    () => {
      status.value = null;
      unavailable.value = false;
    }
  );
  usePolling(refresh, INTERVAL_MS);

  return {
    status,
    unavailable,
    running: computed(() => status.value?.State === 'Running'),
    active: computed(() => isMeasurementActive(status.value)),
    refresh,
  };
}
