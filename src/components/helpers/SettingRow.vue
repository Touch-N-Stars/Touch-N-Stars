<template>
  <!-- One setting in one line: the control on the right, the explanation behind a tap -->
  <div class="flex flex-col">
    <div class="flex min-h-touch items-center gap-3 py-1">
      <button
        v-if="description"
        type="button"
        class="flex min-h-touch min-w-0 flex-1 items-center gap-1.5 text-left"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span class="min-w-0 text-sm font-medium text-content break-words">{{ label }}</span>
        <ChevronDownIcon
          class="h-4 w-4 shrink-0 text-content-faint transition-transform"
          :class="{ 'rotate-180': open }"
        />
      </button>
      <span v-else class="min-w-0 flex-1 text-sm font-medium text-content break-words">
        {{ label }}
      </span>
      <div class="flex max-w-[60%] shrink-0 items-center gap-2"><slot /></div>
    </div>
    <p v-if="open && description" class="pb-3 text-xs text-content-muted whitespace-pre-line">
      {{ description }}
    </p>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';

defineProps({
  label: { type: String, required: true },
  description: { type: String, default: '' },
});
const open = ref(false);
</script>
