<template>
  <div class="grid grid-cols-3 gap-2">
    <div v-for="axis in axes" :key="axis.label" class="tns-stat-tile min-w-0">
      <span class="tns-stat-label">{{ axis.label }}</span>
      <span class="tns-stat-value">{{ axis.value }}</span>
    </div>
  </div>
  <NativeGuiderSheetControls v-if="isNativeGuider" />
  <ControlGuider v-else inline />
</template>

<script setup>
import { computed, defineAsyncComponent } from 'vue';
import ControlGuider from '@/components/guider/ControlGuider.vue';
import { apiStore } from '@/store/store';
import { useGuiderRms } from '@/composables/useGuiderRms';
import { isNativeGuiderInUse } from '@/utils/nativeGuider';

// Only loaded with the built-in guider, which asks before it calibrates or ends a coach session
const NativeGuiderSheetControls = defineAsyncComponent(
  () => import('./NativeGuiderSheetControls.vue')
);

const store = apiStore();
const isNativeGuider = computed(() => isNativeGuiderInUse(store));
const guiderRms = useGuiderRms();
const axes = computed(() => {
  const rms = guiderRms.value;
  // NINA keeps the last RMS after a stop, which would read as current
  const guiding = store.guiderInfo.State === 'Guiding';
  const value = (axis) =>
    guiding && Number.isFinite(axis?.Arcseconds) ? `${axis.Arcseconds.toFixed(2)}″` : '–';
  return [
    { label: 'RMS', value: value(rms?.Total) },
    { label: 'RA', value: value(rms?.RA) },
    { label: 'Dec', value: value(rms?.Dec) },
  ];
});
</script>
