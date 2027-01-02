// The camera's default gain, offset, readout modes and binning, for the simple mode and the camera
// sheet.
//
// Gain and offset are the profile defaults (CameraSettings-Gain/-Offset): N.I.N.A. uses them for
// every exposure whose gain or offset is -1 ("camera default"); an exposure can still carry its own
// values. Readout mode and binning only take effect when the connected camera is told as well, so
// they go to the camera first and then into the profile.
import { computed, onScopeDispose, ref } from 'vue';
import apiService from '@/services/apiService';
import { useProfileSetting } from '@/composables/useProfileSetting';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { setCameraBinning } from '@/utils/cameraBinning';

const BINNING_SETTLE_MS = 10000;

function numberOr(value, fallback) {
  const n = Number(value);
  return value === null || value === undefined || !Number.isFinite(n) ? fallback : n;
}

export function useCameraDefaults() {
  const store = apiStore();
  const camera = computed(() => store.cameraInfo ?? {});
  const settings = computed(() => store.profileInfo?.CameraSettings ?? {});

  // A profile that never stored a value, or -1 for "whatever the camera has", shows what the
  // camera is set to right now
  const stored = (value, current) => (value === -1 ? current : (value ?? current));
  const gain = useProfileSetting('CameraSettings-Gain', {
    source: () => stored(settings.value.Gain, camera.value.Gain),
  });
  const offset = useProfileSetting('CameraSettings-Offset', {
    source: () => stored(settings.value.Offset, camera.value.Offset),
  });
  const readout = Object.fromEntries(
    [
      ['image', 'ReadoutModeForNormalImages'],
      ['snapshot', 'ReadoutModeForSnapImages'],
    ].map(([type, name]) => [
      type,
      useProfileSetting(`CameraSettings-${name}`, {
        source: () => settings.value[name] ?? camera.value[name],
        fallback: 0,
      }),
    ])
  );

  // The pickers need a number to show; a camera that reports nothing starts at the minimum
  const gainValue = computed(() => numberOr(gain.value.value, camera.value.GainMin ?? 0));
  const offsetValue = computed(() => numberOr(offset.value.value, camera.value.OffsetMin ?? 0));
  const readoutValues = computed(() => ({
    image: numberOr(readout.image.value.value, 0),
    snapshot: numberOr(readout.snapshot.value.value, 0),
  }));
  const readoutModes = computed(() => camera.value.ReadoutModes ?? []);
  const binningModes = computed(() => camera.value.BinningModes ?? []);
  // The polled state follows a moment later: until then what was chosen stands
  const cameraBinning = computed(() => `${camera.value.BinX ?? 1}x${camera.value.BinY ?? 1}`);
  const chosenBinning = ref('');
  const binningValue = computed(() => chosenBinning.value || cameraBinning.value);
  let binningTimer = null;
  onScopeDispose(() => clearTimeout(binningTimer));

  // Since ninaAPI 2.2.14.4 there is one mode per image type, before that one for both
  const readoutPerType = computed(
    () => store.isPINS || store.checkVersionNewerOrEqual(store.currentApiVersion, '2.2.14.4')
  );

  const saving = ref(false);
  const cameraError = ref('');
  const error = computed(() => gain.error.value || offset.error.value || cameraError.value || '');

  // PINS takes the readout mode through its camera setting route
  async function setCameraReadout(type, mode) {
    if (store.isPINS) {
      const settingName =
        type === 'image' ? 'ReadoutModeForNormalImages' : 'ReadoutModeForSnapImages';
      return apiService.cameraAction(`set-setting?settingName=${settingName}&newValue=${mode}`);
    }
    if (readoutPerType.value) return apiService.setReadoutModeType(type, mode);
    return type === 'image' ? apiService.setReadoutMode(mode) : { Success: true };
  }

  /** Runs `write`; when it did not take, the select goes back to `current()`. */
  async function fromSelect(select, current, write) {
    saving.value = true;
    cameraError.value = '';
    let applied = false;
    try {
      applied = await write();
    } catch (err) {
      console.error('[useCameraDefaults] Error setting the camera:', err);
      cameraError.value = err?.message || String(err);
    } finally {
      saving.value = false;
      // The select keeps the picked option even when the bound value did not change
      if (!applied) select.value = String(current());
    }
  }

  /** @param {('image'|'snapshot')[]} types the kinds of picture the mode is for */
  function saveReadoutMode(select, types) {
    const mode = Number(select.value);
    return fromSelect(
      select,
      () => readoutValues.value[types[0]],
      async () => {
        for (const type of types) {
          const response = await setCameraReadout(type, mode);
          // Refused (e.g. while the camera is exposing): toasted, the profile stays as it was
          reportBackendRefusal(response, 'components.backendErrors.readout');
          if (response?.Success === false) return false;
        }
        for (const type of types) if (!(await readout[type].save(mode))) return false;
        return true;
      }
    );
  }

  function saveBinning(select) {
    const mode = select.value;
    return fromSelect(
      select,
      () => binningValue.value,
      async () => {
        const response = await setCameraBinning(mode);
        reportBackendRefusal(response, 'components.backendErrors.binning');
        // Also a request the app cancelled itself on resume: nobody knows whether it got there
        if (response?.Success === false) return false;
        chosenBinning.value = mode;
        clearTimeout(binningTimer);
        binningTimer = setTimeout(() => (chosenBinning.value = ''), BINNING_SETTLE_MS);
        const [x, y] = mode.split('x').map(Number);
        await binX.save(x);
        await binY.save(y);
        return true;
      }
    );
  }
  const binX = useProfileSetting('CameraSettings-BinningX');
  const binY = useProfileSetting('CameraSettings-BinningY');

  return {
    camera,
    gain,
    gainValue,
    offset,
    offsetValue,
    readout,
    readoutModes,
    readoutPerType,
    readoutValues,
    saveReadoutMode,
    binningModes,
    binningValue,
    saveBinning,
    saving,
    cameraError,
    error,
  };
}
