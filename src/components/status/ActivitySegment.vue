<template>
  <!-- Stays at the left edge while the bar scrolls and keeps its width, so nothing beside it moves.
       Opaque, because the other segments pass underneath. -->
  <button
    type="button"
    class="tns-status-seg sticky! left-0 z-2! w-37 sm:w-52 bg-surface-1!"
    data-testid="activity"
  >
    <span
      class="flex w-full items-center gap-1 text-[10px] uppercase leading-none tracking-wide text-content-faint"
    >
      <span class="truncate">{{ t('components.statusBar.activity.label') }}</span>
      <PanelChevron class="w-3.5 h-3.5 -my-0.5 text-content" :open="open" />
      <span v-if="activity?.others" class="ml-auto text-content-muted">+{{ activity.others }}</span>
    </span>
    <span
      class="w-full truncate text-left text-xs font-semibold leading-tight tabular-nums"
      :class="activity ? 'text-content' : 'text-content-muted'"
    >
      {{ activity?.text ?? t('components.statusBar.activity.idle') }}
    </span>
    <span
      v-if="activity && activity.percent !== null"
      class="absolute inset-x-0 bottom-0 h-[3px] bg-surface-3"
    >
      <span
        :key="activity.source"
        class="block h-full bg-accent transition-[width] duration-300"
        :style="{ width: `${activity.percent}%` }"
      ></span>
    </span>
  </button>
</template>

<script setup>
import { useI18n } from 'vue-i18n';
import { useCurrentActivity } from '@/composables/useActivity';
import PanelChevron from './PanelChevron.vue';

defineProps({
  open: { type: Boolean, default: false },
});

const { t } = useI18n();
const activity = useCurrentActivity();
</script>
