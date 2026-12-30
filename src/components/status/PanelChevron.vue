<template>
  <!-- Says that a status bar panel can be opened (up) or closed (down) -->
  <ChevronUpIcon
    class="shrink-0 stroke-[2.5] transition-transform duration-200"
    :class="{ 'rotate-180': open }"
    aria-hidden="true"
  />
</template>

<script setup>
import { ChevronUpIcon } from '@heroicons/vue/24/outline';

defineProps({
  open: { type: Boolean, default: false },
});
</script>
