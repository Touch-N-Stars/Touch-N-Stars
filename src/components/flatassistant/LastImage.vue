<template>
  <div class="bg-surface-1">
    <!-- Never higher than what the screen leaves beside bars and progress -->
    <img
      v-if="imagetStore.imageData"
      :src="displayImageData"
      :alt="$t('components.flatassistant.lastFlat')"
      class="mx-auto max-h-[max(9rem,calc(100dvh-26rem))] w-full object-contain landscape:max-h-[max(9rem,calc(100dvh-18rem))]"
    />
    <HistogramChart
      v-if="imagetStore.imageData"
      :imageUrl="imagetStore.imageData"
      collapsibleStats
      toolbarInChart
      lockFullRange
    />
  </div>
</template>

<script setup>
import { useImagetStore } from '@/store/imageStore';
import { useRawStretch } from '@/composables/useRawStretch';
import HistogramChart from '@/components/helpers/HistogramChart.vue';

const imagetStore = useImagetStore();

// The histogram is always visible here, so the raw data loads with every new flat.
// imageStore releases the entry whenever it replaces imageData.
const { displayUrl: displayImageData } = useRawStretch(
  () => imagetStore.imageData,
  () => ({ kind: 'prepared' }),
  () => true
);
</script>
