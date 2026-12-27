<template>
  <div
    class="h-2 w-full overflow-hidden rounded-full bg-surface-3"
    role="progressbar"
    :aria-valuenow="Math.round(percent)"
    aria-valuemin="0"
    aria-valuemax="100"
  >
    <div
      class="h-full bg-accent transition-[width] duration-150"
      :style="{ width: `${percent}%` }"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  done: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
});

const percent = computed(() =>
  props.total > 0 ? Math.min(100, (props.done / props.total) * 100) : 0
);
</script>
