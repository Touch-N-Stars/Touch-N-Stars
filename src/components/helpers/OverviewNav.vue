<template>
  <!-- The list a settings page starts with: one line per entry with what it is set to -->
  <nav class="flex flex-col gap-4">
    <div v-for="block in blocks" :key="block.id" class="flex flex-col gap-1" :data-block="block.id">
      <h2 v-if="block.title" class="tns-section-title">{{ block.title }}</h2>
      <div
        class="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-1"
      >
        <button
          v-for="entry in block.entries"
          :key="entry.id"
          type="button"
          class="flex min-h-touch w-full items-center gap-2 px-4 py-2 text-left"
          :class="entry.id === activeId ? 'bg-accent/10' : ''"
          :aria-current="entry.id === activeId ? 'true' : undefined"
          :data-testid="`${testPrefix}-${entry.id}`"
          @click="$emit('open', entry.id)"
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-sm font-semibold text-content">{{ entry.title }}</span>
            <span v-if="entry.summary" class="text-xs text-content-muted break-words">
              {{ entry.summary }}
            </span>
          </span>
          <span v-if="entry.badge" class="shrink-0 text-xs text-accent">{{ entry.badge }}</span>
          <ChevronRightIcon class="h-5 w-5 shrink-0 text-content-faint" />
        </button>
      </div>
    </div>
  </nav>
</template>

<script setup>
import { ChevronRightIcon } from '@heroicons/vue/24/outline';

defineProps({
  /** [{ id, title?, entries: [{ id, title, summary?, badge? }] }] */
  blocks: { type: Array, required: true },
  activeId: { type: String, default: null },
  testPrefix: { type: String, required: true },
});
defineEmits(['open']);
</script>
