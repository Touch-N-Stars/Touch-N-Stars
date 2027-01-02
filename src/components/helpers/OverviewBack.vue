<template>
  <button
    type="button"
    class="flex min-h-touch items-center gap-2 text-left"
    :aria-label="`${overview ?? $t('components.settings.overview.all')}, ${title}`"
  >
    <ChevronLeftIcon class="h-5 w-5 shrink-0 text-accent" />
    <span class="text-base font-semibold text-content">{{ title }}</span>
  </button>
</template>

<script setup>
import { ChevronLeftIcon } from '@heroicons/vue/24/outline';

defineProps({
  title: { type: String, required: true },
  /** Name of the overview it leads back to, the settings by default */
  overview: { type: String, default: null },
});
</script>
