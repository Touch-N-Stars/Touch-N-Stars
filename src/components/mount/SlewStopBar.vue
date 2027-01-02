<template>
  <div class="p-1.5">
    <!-- Filled, unlike the other danger buttons: it has to be found at a glance -->
    <button
      type="button"
      class="tns-btn-danger bg-status-danger! text-ground!"
      @click="$emit('stop')"
    >
      <Spinner v-if="stopping" size="sm" />
      <StopCircleIcon v-else class="w-6 h-6 shrink-0" />
      {{
        stopsSequence
          ? $t('components.mount.control.stopSlewAndSequence')
          : $t('components.guider.calibrationAssistant.stopSlew')
      }}
    </button>
  </div>
</template>

<script setup>
import { StopCircleIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';

defineProps({
  stopsSequence: { type: Boolean, default: false },
  stopping: { type: Boolean, default: false },
});
defineEmits(['stop']);
</script>
