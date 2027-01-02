// What the camera page takes its pictures with: exposure time, gain, binning and filter, and the
// stops the ruler offers for the first two.
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import apiService from '@/services/apiService';
import { useCameraDefaults } from '@/composables/useCameraDefaults';
import { useCameraStore } from '@/store/cameraStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { binningChanging } from '@/utils/cameraBinning';
import { exposureStops, gainStops } from '@/utils/captureStops';

const SAVE_DELAY_MS = 500;
// Long enough for a filter changed by hand
const FILTER_TIMEOUT_MS = 60_000;

// Runs `write` once the value has settled, and at the latest when the page is left.
function useDelayedSave(write, pending = ref(false)) {
  let timer = null;
  const flush = () => {
    clearTimeout(timer);
    if (!pending.value) return;
    pending.value = false;
    write();
  };
  onScopeDispose(flush);
  return {
    pending,
    schedule() {
      pending.value = true;
      clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DELAY_MS);
    },
  };
}

// Keeps the last value that is not one of the regular stops, so its stop does not vanish under the
// finger while the ruler moves away from it.
function useExtraStop(value, build) {
  const extra = ref(value.value);
  const stops = computed(() => build(extra.value));
  watch(value, (next) => {
    if (!stops.value.some((stop) => stop.value === next)) extra.value = next;
  });
  return stops;
}

export function useCaptureSettings() {
  const store = apiStore();
  const cameraStore = useCameraStore();
  const settingsStore = useSettingsStore();
  const sequenceStore = useSequenceStore();

  // --- Exposure time ---
  const exposure = computed(() => settingsStore.camera.exposureTime);
  const exposureSave = useDelayedSave(() => settingsStore.saveCameraSettings());
  watch(exposure, exposureSave.schedule);

  // --- Gain: like the settings dialog, test pictures and the camera's default share one ---
  const { gain: defaultGain, gainValue: defaultGainValue, ...camera } = useCameraDefaults();
  const { snapshotGainHeld } = storeToRefs(cameraStore);
  const gainSave = useDelayedSave(() => {
    const next = cameraStore.snapshotGain;
    cameraStore.saveSnapshotGain(next);
    defaultGain.save(next);
  }, snapshotGainHeld);
  const gain = computed(() =>
    cameraStore.snapshotGain === -1 ? defaultGainValue.value : cameraStore.snapshotGain
  );
  function setGain(value) {
    if (value === gain.value) return;
    cameraStore.snapshotGain = value;
    gainSave.schedule();
  }

  // --- Binning and filter: neither may change under a picture ---
  const locked = computed(
    () =>
      sequenceStore.sequenceRunning ||
      store.cameraInfo.IsExposing ||
      cameraStore.loading ||
      cameraStore.isLooping ||
      camera.saving.value
  );
  // INDI can leave the camera at a binning that is not in its list, such as 1x2
  const binnings = computed(() => camera.binningModes.value.map(({ Name }) => Name));
  const filters = computed(() =>
    store.filterInfo.Connected ? (store.filterInfo.AvailableFilters ?? []) : []
  );
  const filterName = computed(
    () => filters.value.find(({ Id }) => Id === store.filterNr)?.Name ?? '–'
  );
  // The backend answers before the wheel has arrived; only the reported filter tells.
  const wantedFilter = ref(null);
  const filterMoving = computed(
    () => store.filterInfo.Connected && (wantedFilter.value !== null || store.filterInfo.IsMoving)
  );
  let filterTimer = null;
  function endFilterChange() {
    clearTimeout(filterTimer);
    wantedFilter.value = null;
    store.filterNr = store.filterInfo.SelectedFilter?.Id ?? null;
  }
  onScopeDispose(() => clearTimeout(filterTimer));
  async function setFilter(id) {
    if (filterMoving.value) return;
    store.filterNr = id;
    wantedFilter.value = id;
    // A wheel that never reports the filter must not block the camera for good
    filterTimer = setTimeout(endFilterChange, FILTER_TIMEOUT_MS);
    const response = await apiService.changeFilter(id);
    if (reportBackendRefusal(response, 'components.backendErrors.filterChange')) endFilterChange();
    else await store.refreshDeviceInfo('filter');
  }
  watch(
    () => [store.filterInfo.SelectedFilter?.Id, store.filterInfo.IsMoving],
    ([id, moving], [, wasMoving]) => {
      if (wantedFilter.value === null || moving) return;
      if (id === wantedFilter.value || wasMoving) endFilterChange();
    }
  );
  // A sequence or another page may move the wheel too
  watch(
    () => store.filterInfo.SelectedFilter?.Id,
    (id) => {
      if (wantedFilter.value === null) store.filterNr = id ?? null;
    },
    { immediate: true }
  );

  return reactive({
    exposure,
    setExposure: (value) => (settingsStore.camera.exposureTime = value),
    exposureStops: useExtraStop(exposure, exposureStops),
    gain,
    setGain,
    gainStops: useExtraStop(gain, (extra) =>
      gainStops({
        list: store.cameraInfo.Gains ?? [],
        min: store.cameraInfo.GainMin,
        max: store.cameraInfo.GainMax,
        extra,
      })
    ),
    // The ISO steps of a DSLR: nothing in between can be set
    gainIsList: computed(() => store.cameraInfo.Gains?.length > 0),
    binnings,
    binning: camera.binningValue,
    binningChanging,
    setBinning: (name) => camera.saveBinning({ value: name }),
    filters,
    filterId: computed(() => store.filterNr),
    filterName,
    filterMoving,
    setFilter,
    locked,
    // Read again before each picture of a series
    readForCapture: () => ({
      exposureTime: settingsStore.camera.exposureTime,
      gain: cameraStore.snapshotGain,
      solve: settingsStore.camera.useSolve,
    }),
  });
}
