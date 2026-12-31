import { ref, shallowRef, watch } from 'vue';
import { usePolling } from '@/composables/usePolling';
import { apiStore } from '@/store/store';
import apiService from '@/services/apiService';

export function focusErrors(history) {
  const scored = history.filter((row) => Number.isFinite(row.Error));
  const paired = scored.filter((row) => Number.isFinite(row.Direct));
  const mean = (rows, error) =>
    rows.length ? rows.reduce((sum, row) => sum + Math.abs(error(row)), 0) / rows.length : null;
  return {
    count: scored.length,
    mean: mean(scored, (row) => row.Error),
    paired: paired.length,
    thermal: mean(paired, (row) => row.Error),
    direct: mean(paired, (row) => row.Direct - row.Position),
  };
}

// A missing plugin is normal. Once available, refresh only while the tab is visible.
export function usePredictiveFocus(currentTab) {
  const store = apiStore();
  const available = ref(false);
  const status = shallowRef(null);
  let generation = 0;
  const loading = ref(false);
  let missingRoute = false;
  let skipTicks = 0;

  watch(
    [() => store.connectionEpoch, () => store.isTnsPluginConnected, () => store.profileInfo?.Id],
    () => {
      generation++;
      missingRoute = false;
      skipTicks = 0;
      loading.value = false;
      available.value = false;
      status.value = null;
    },
    { flush: 'sync' }
  );

  const poller = usePolling(async () => {
    if (!store.isTnsPluginConnected || missingRoute) return;
    if (available.value && currentTab.value !== 'predictive') return;
    if (skipTicks > 0) {
      skipTicks--;
      return;
    }

    const request = generation;
    const result = await apiService.predictiveFocusStatus();
    if (request !== generation) return;
    loading.value = false;

    if (result?.Success === true && result.Installed === true && result.Response?.State) {
      status.value = result.Response;
      available.value = true;
    } else {
      status.value = null;
      missingRoute = result?.StatusCode === 404;
      if (missingRoute || result?.Installed === false) available.value = false;
      // The server can start before the plugin. Probe again after 30 seconds
      // while Focus is open, but avoid polling older servers without this route.
      if (!available.value) skipTicks = 9;
    }
  }, 3000);

  watch(currentTab, (tab) => {
    if (tab !== 'predictive') return;
    generation++;
    loading.value = true;
    status.value = null;
    poller.stop();
    poller.start();
  });

  return { available, status, loading };
}
