import { computed } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';

const UNKNOWN_MAX = 999999;

/** Moves the focuser to a position by hand. */
export function useFocuserMove() {
  const store = apiStore();
  const max = computed(() =>
    store.focuserInfo.MaxStep > 0 ? store.focuserInfo.MaxStep : UNKNOWN_MAX
  );
  const moving = computed(() => !!store.focuserInfo.IsMoving);
  // The backend carries out a move during an autofocus too, which spoils its curve
  const blocked = computed(() => !!store.focuserAfInfo?.autofocus_running);

  async function moveTo(position) {
    if (blocked.value) return false;
    const response = await apiService.moveFocuser(position);
    if (reportBackendRefusal(response, 'components.backendErrors.focuserMove')) return false;
    store.refreshDeviceInfo('focuser');
    return true;
  }

  async function stop() {
    // Refused with 409 while an autofocus, sequence or filter offset run moves the focuser.
    const response = await apiService.focusAction('stop-move');
    reportBackendRefusal(response, 'components.backendErrors.focuserStop');
  }

  return { max, moving, blocked, moveTo, stop };
}
