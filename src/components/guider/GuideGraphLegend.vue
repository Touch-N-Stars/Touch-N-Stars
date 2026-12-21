<template>
  <!-- One button per series. A button is lower than a finger needs; its touch area goes on over
       the top of the chart, which takes no taps. -->
  <div
    class="relative z-10 grid grid-cols-5 gap-x-1 px-1 @min-[28.5rem]:@max-xl:gap-x-0.5 @min-[28.5rem]:@max-xl:px-0.5"
    role="group"
    :aria-label="$t('components.guider.graphPanel.legend')"
  >
    <button
      v-for="{ id, label, mark, color } in series"
      :key="id"
      type="button"
      class="relative flex h-8 min-w-0 flex-col items-center justify-center gap-1 rounded-chip text-[11px] @min-[28.5rem]:@max-xl:text-[10px] leading-none whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 before:absolute before:inset-x-0 before:top-0 before:h-touch before:content-['']"
      :class="isHidden(id) ? 'text-content-muted line-through' : 'bg-surface-3 text-content'"
      :aria-pressed="!isHidden(id)"
      :aria-label="`${label}: ${$t(`components.guider.graphPanel.series.${id}`)}`"
      :title="$t(`components.guider.graphPanel.series.${id}`)"
      :data-series="id"
      @click="guiderStore.toggleGraphSeries(id)"
    >
      <span>{{ label }}</span>
      <span
        :class="[MARKS[mark], { 'opacity-25': isHidden(id) }]"
        :style="{ backgroundColor: color }"
        aria-hidden="true"
      ></span>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useGuiderStore } from '@/store/guiderStore';
import { GUIDE_GRAPH_SERIES } from './guideGraphSeries';

// Drawn like in the chart
const MARKS = {
  line: 'h-0.5 w-7 rounded-full',
  bar: 'h-1.5 w-7',
  triangle: 'h-2 w-2.5 [clip-path:polygon(50%_0,100%_100%,0_100%)]',
};

const { t } = useI18n();
const series = computed(() =>
  GUIDE_GRAPH_SERIES.map((entry) => ({ ...entry, label: entry.label ?? t(entry.labelKey) }))
);

const guiderStore = useGuiderStore();
const isHidden = (id) => guiderStore.hiddenGraphSeries.includes(id);
</script>
