<template>
  <button @click="stopSlew" class="tns-btn-danger px-2!">
    <StopCircleIcon class="w-5 h-5 shrink-0" />
    {{ $t('components.guider.calibrationAssistant.stopSlew') }}
  </button>
</template>

<script setup>
import { useFramingStore } from '@/store/framingStore';
import { StopCircleIcon } from '@heroicons/vue/24/outline';

const framingStore = useFramingStore();

// Deliberately not behind a confirmation: this is the emergency stop for a
// moving mount and has to take effect on the first tap.
function stopSlew() {
  framingStore.slewStop();
}
</script>
