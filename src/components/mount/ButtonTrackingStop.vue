<template>
  <button
    v-if="store.mountInfo.CanSetTrackingEnabled"
    @click="stopTracking"
    :disabled="store.mountIsParked"
    class="tns-btn-secondary"
    :class="{ 'border-accent': store.mountInfo.TrackingMode === 'Stopped' }"
  >
    <StopCircleIcon class="w-5 h-5 shrink-0" />
    {{ $t('components.simpleMode.mountActions.stopTracking') }}
  </button>
</template>

<script setup>
import apiService from '@/services/apiService';
import { StopCircleIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { isBackendRefusal, toastBackendError } from '@/utils/backendErrors';
import { wait } from '@/utils/utils';

const store = apiStore();

// NINA's tracking mode for "stopped"
const TRACKING_STOPPED = 4;
// Two device polls plus slack.
const TRACKING_SETTLE_MS = 5000;

async function stopTracking() {
  // The mount can be parked between render and click (e.g. by a running sequence).
  if (store.mountIsParked) return;
  const response = await apiService.setTrackingMode(TRACKING_STOPPED);
  if (!isBackendRefusal(response)) return;
  // ninaAPI can answer Success: false although the mode changed, so the mount's own state decides.
  await wait(TRACKING_SETTLE_MS);
  if (store.mountInfo.TrackingEnabled) {
    toastBackendError(response, 'components.backendErrors.mountTracking');
  }
}
</script>
