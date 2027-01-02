import { computed, ref } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useGuiderStore } from '@/store/guiderStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useGuiderStop } from '@/composables/useGuiderStop';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { guiderActions } from '@/utils/guiderActions';

/**
 * The bar of PHD2 and of every other guider that N.I.N.A. drives, see guiderActions().
 * @param {object} [options]
 * @param {boolean} [options.pageActions] also what opens on the PHD2 page; its caller handles
 *   star, calibrationAssistant and calibrationData itself
 */
export function useGuiderCommands({ pageActions = true } = {}) {
  const store = apiStore();
  const guiderStore = useGuiderStore();
  const settingsStore = useSettingsStore();
  const { mayStop } = useGuiderStop();
  const pending = ref(null);

  const isPhd2 = computed(() => store.guiderInfo.DeviceId === 'PHD2_Single');
  // What only PHD2 can do goes through the connection of the plugin to PHD2
  const phd2Connected = computed(
    () => isPhd2.value && guiderStore.phd2Connection?.IsConnected === true
  );

  const actions = computed(() =>
    guiderActions({
      state: store.guiderInfo.State,
      isCalibrated: !(isPhd2.value && settingsStore.guider.phd2ForceCalibration),
      supports: [
        'calibrate',
        ...(isPhd2.value ? ['loop'] : []),
        ...(phd2Connected.value ? ['findStar'] : []),
        ...(phd2Connected.value && pageActions ? ['star', 'calibrationAssistant'] : []),
        ...(phd2Connected.value && pageActions && store.isPINS ? ['calibrationData'] : []),
      ],
    })
  );

  const stopGuider = () =>
    isPhd2.value && store.checkVersionNewerOrEqual(store.currentTnsPluginVersion, '1.1.4.0')
      ? apiService.setPHD2StopGuiding()
      : apiService.guiderAction('stop');

  const COMMANDS = {
    start: [() => apiService.guiderStart(false), 'components.backendErrors.guidingStart'],
    calibrate: [() => apiService.guiderStart(true), 'components.backendErrors.guidingStart'],
    loop: [() => apiService.setPHD2StartLooping(), 'components.backendErrors.guidingPictures'],
    findStar: [() => apiService.findPhd2Star(), 'components.backendErrors.guidingStar'],
    stop: [stopGuider, 'components.backendErrors.guidingStop'],
  };

  /** Sends start, calibrate, loop, findStar or stop and shows why it was refused. */
  async function run(action) {
    if (action === 'stop' && !(await mayStop(store.guiderInfo.State))) return;
    const [send, errorKey] = COMMANDS[action];
    pending.value = action;
    try {
      reportBackendRefusal(await send(), errorKey);
    } finally {
      // A stop may overtake a start that has not been answered yet
      if (pending.value === action) pending.value = null;
    }
  }

  return { actions, pending, run };
}
