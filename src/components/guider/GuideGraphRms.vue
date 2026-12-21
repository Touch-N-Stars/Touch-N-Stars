<template>
  <!-- The three RMS values in the unit of the guider -->
  <span
    class="grid grid-cols-3 text-center tabular-nums whitespace-nowrap"
    :class="inline ? 'gap-x-3' : 'gap-x-1 @min-[28.5rem]:@max-xl:gap-x-0.5'"
  >
    <span
      v-for="{ axis, label } in axes"
      :key="axis"
      class="flex min-w-0 items-center justify-center"
      :class="inline ? 'gap-1' : 'flex-col gap-0.5'"
    >
      <span class="leading-none text-content-muted" :class="inline ? 'text-xs' : 'text-[10px]'">{{
        label
      }}</span>
      <span
        class="leading-none font-semibold text-content"
        :class="inline ? 'text-sm' : 'text-[11px] @min-[28.5rem]:@max-xl:text-[10px]'"
        >{{ rmsText(axis) }}</span
      >
    </span>
  </span>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { guideRms } from '@/utils/guideRms';

defineProps({ inline: Boolean });

const { t } = useI18n();
const axes = computed(() => [
  { axis: 'RA', label: 'RA' },
  { axis: 'Dec', label: 'DEC' },
  { axis: 'Total', label: t('components.guider.graphPanel.total') },
]);

const store = apiStore();

function rmsText(axis) {
  const rms = guideRms(store, axis);
  return rms ? `${rms.text}${rms.inArcseconds ? '"' : 'px'}` : '--';
}
</script>
