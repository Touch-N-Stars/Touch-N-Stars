import { computed, ref } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { normalizeAngle } from '@/utils/rotatorState';

/** Turns the rotator to a mechanical position by hand. */
export function useRotatorMove() {
  const store = apiStore();
  const sending = ref(false);
  const moving = computed(() => Boolean(store.rotatorInfo.IsMoving));
  // A second move while one is running would leave N.I.N.A. waiting for the first forever
  const busy = computed(() => moving.value || sending.value);

  async function moveTo(position) {
    if (busy.value) return;
    sending.value = true;
    try {
      const response = await apiService.moveMechanicalRotator(normalizeAngle(position));
      if (reportBackendRefusal(response, 'components.backendErrors.rotatorMove')) return;
      await store.refreshDeviceInfo('rotator');
    } finally {
      sending.value = false;
    }
  }

  async function stop() {
    const response = await apiService.rotatorAction('stop-move');
    if (reportBackendRefusal(response, 'components.backendErrors.rotatorStop')) return;
    await store.refreshDeviceInfo('rotator');
  }

  return { moving, busy, moveTo, stop };
}
