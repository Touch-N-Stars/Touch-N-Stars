<template>
  <!-- The night from dusk to dawn: imaged so far, still planned, and now -->
  <div v-if="line" class="flex flex-col gap-1.5" data-testid="night-line">
    <div class="relative h-3">
      <div class="absolute inset-0 overflow-hidden rounded-full bg-surface-3">
        <div
          v-if="line.planned"
          class="absolute inset-y-0 bg-accent/35"
          :style="place(line.planned)"
        ></div>
        <div v-if="line.done" class="absolute inset-y-0 bg-accent" :style="place(line.done)"></div>
      </div>
      <div
        class="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-content"
        :style="{ left: `${line.now}%` }"
      ></div>
    </div>
    <div class="flex justify-between gap-2 text-xs text-content-muted tabular-nums">
      <span>{{ $t('components.overview.dusk', { time: formatClock(span.duskMs) }) }}</span>
      <span>{{ $t('components.overview.dawn', { time: formatClock(span.dawnMs) }) }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { nightLine } from '@/utils/nightLine';
import { formatClock } from '@/utils/sequenceSimple';

const props = defineProps({
  /** nightSpan(), null where there is no night to show */
  span: { type: Object, default: null },
  nowMs: { type: Number, required: true },
  /** Time of the night's first picture */
  firstMs: { type: Number, default: null },
  /** When the sequence is through, null when it does not tell */
  endMs: { type: Number, default: null },
});

const line = computed(() => props.span && nightLine(props.span, props));
const place = ({ from, to }) => ({ left: `${from}%`, width: `${to - from}%` });
</script>
