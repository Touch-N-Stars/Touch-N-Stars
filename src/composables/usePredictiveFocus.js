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
  const loading = ref(false);
  const refreshFailed = ref(false);
  let generation = 0;
  let missingRoute = false;
  let skipTicks = 0;
  let probeOnReconnect = false;

  function forgetPlugin() {
    available.value = false;
    status.value = null;
    refreshFailed.value = false;
  }

  watch(
    [() => store.connectionEpoch, () => store.profileInfo?.Id, () => store.isTnsPluginConnected],
    ([epoch, profile, connected], [oldEpoch, oldProfile]) => {
      // Ignore late responses even when the same rig reconnects before they arrive.
      generation++;
      missingRoute = false;
      skipTicks = 0;
      loading.value = false;
      probeOnReconnect = connected;
      if (epoch !== oldEpoch || profile !== oldProfile) {
        forgetPlugin();
      } else if (!connected && available.value) {
        refreshFailed.value = true;
      }
    },
    { flush: 'sync' }
  );

  const poller = usePolling(async () => {
    if (!store.isTnsPluginConnected || missingRoute) return;
    if (available.value && !probeOnReconnect && currentTab.value !== 'predictive') return;
    if (skipTicks > 0) {
      skipTicks--;
      return;
    }

    const request = generation;
    const result = await apiService.predictiveFocusStatus();
    if (request !== generation) return;
    loading.value = false;
    if (result?.StatusCode === 499) return;

    probeOnReconnect = false;
    if (result?.Success === true && result.Installed === true && result.Response?.State) {
      status.value = result.Response;
      available.value = true;
      refreshFailed.value = false;
      return;
    }

    missingRoute = result?.StatusCode === 404;
    if (missingRoute || result?.Installed === false) {
      forgetPlugin();
    } else {
      refreshFailed.value = true;
    }

    // Discover late plugins after 30 seconds. A missing route waits for reconnect.
    if (!available.value) skipTicks = 9;
  }, 3000);

  watch(currentTab, (tab) => {
    if (tab !== 'predictive') return;
    generation++;
    loading.value = true;
    poller.stop();
    poller.start();
  });

  return { available, status, loading, refreshFailed };
}
