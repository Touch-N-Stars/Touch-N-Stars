<template>
  <!-- The buttons say how far they move. What the slot brings stands between out and in. -->
  <div class="flex gap-1">
    <template v-for="(step, index) in steps" :key="index">
      <slot v-if="index === 2" />
      <button
        type="button"
        class="tns-btn-secondary min-w-0 flex-1 px-1!"
        :disabled="blocked"
        :data-testid="`focuser-step-${index}`"
        @click="moveBy(index, step)"
      >
        <Spinner v-if="loadingButton === index" size="sm" class="text-accent" />
        <span v-else class="text-base font-semibold tabular-nums">
          {{ step < 0 ? '−' : '+' }}{{ Math.abs(step) }}
        </span>
      </button>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import Spinner from '@/components/helpers/Spinner.vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';

const store = apiStore();
// Follows the profile so a newly applied AF step size takes effect without reopening the view.
const steps = computed(() => {
  const size = store.profileInfo.FocuserSettings.AutoFocusStepSize;
  const big = Math.max(1, Math.round(size * 5));
  const small = Math.max(1, Math.round(size / 2));
  return [-big, -small, small, big];
});
const isMoving = ref(false);
// The backend carries out a move during an autofocus too, which spoils its curve
const blocked = computed(() => isMoving.value || !!store.focuserAfInfo?.autofocus_running);
const loadingButton = ref(null);
let target = null;
let releaseTimer = null;
let refreshTimer = null;

function release() {
  clearTimeout(releaseTimer);
  loadingButton.value = null;
  isMoving.value = false;
}

async function moveBy(button, step) {
  loadingButton.value = button;
  isMoving.value = true;
  const max = store.focuserInfo.MaxStep > 0 ? store.focuserInfo.MaxStep : Infinity;
  target = Math.min(max, Math.max(0, Math.round(store.focuserInfo.Position + step)));
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(release, 5000);
  const result = await apiService.moveFocuser(target);
  if (reportBackendRefusal(result, 'components.backendErrors.focuserMove')) {
    release();
    return;
  }
  // A small step is done long before the next poll
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => store.refreshDeviceInfo('focuser'), 400);
}

watch(
  () => [store.focuserInfo.IsMoving, store.focuserInfo.Position],
  ([moving, position], [wasMoving]) => {
    if (moving) isMoving.value = true;
    // The poll may miss a short move altogether, then only the position tells
    else if (wasMoving || position === target) release();
  }
);

onBeforeUnmount(() => {
  clearTimeout(releaseTimer);
  clearTimeout(refreshTimer);
});
</script>
