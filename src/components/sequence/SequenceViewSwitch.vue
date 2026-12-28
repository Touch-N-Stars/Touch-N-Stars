<template>
  <!-- Simple cards, the flow or the full tree; all three work on the same sequence -->
  <div
    class="flex p-1 gap-1 rounded-control border border-line bg-surface-2"
    role="radiogroup"
    :aria-label="$t('components.sequence.simple.viewMode')"
  >
    <button
      v-for="mode in VIEW_MODES"
      :key="mode"
      type="button"
      role="radio"
      :aria-checked="viewMode === mode"
      :data-testid="`sequence-view-${mode}`"
      class="flex-1 min-h-touch rounded-chip text-sm font-semibold transition-colors"
      :class="
        viewMode === mode ? 'bg-accent-action text-white' : 'text-content-muted hover:bg-surface-3'
      "
      @click="settingsStore.setSequenceViewMode(mode)"
    >
      {{ $t(`components.sequence.simple.mode.${mode}`) }}
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useSettingsStore } from '@/store/settingsStore';

const VIEW_MODES = ['simple', 'flow', 'full'];

const settingsStore = useSettingsStore();
const viewMode = computed(() => {
  const mode = settingsStore.sequence?.viewMode;
  return VIEW_MODES.includes(mode) ? mode : 'full';
});
</script>
