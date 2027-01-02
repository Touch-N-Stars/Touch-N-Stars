<template>
  <!-- Opens and closes what stands below it -->
  <button
    type="button"
    class="flex min-h-touch w-full items-center justify-between gap-2 text-left text-sm text-content-muted"
    :aria-expanded="open"
    @click="open = !open"
  >
    {{ label }}
    <ChevronDownIcon
      class="h-4 w-4 shrink-0 transition-transform"
      :class="{ 'rotate-180': open }"
    />
  </button>
</template>

<script setup>
import { ChevronDownIcon } from '@heroicons/vue/24/outline';

defineProps({ label: { type: String, required: true } });
const open = defineModel({ type: Boolean, default: false });
</script>
