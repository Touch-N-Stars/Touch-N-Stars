<template>
  <!-- What is on show: target, state, frames and when the last one came in -->
  <div class="relative flex min-h-12 min-w-0 items-center gap-2" data-testid="livestack-header">
    <div class="min-w-0 flex-1">
      <p
        class="flex items-center gap-1 rounded-sm text-sm font-semibold leading-tight text-content"
      >
        <span class="truncate" data-testid="livestack-target">
          {{ store.selectedTarget?.label ?? t('plugins.livestack.no_target') }}
        </span>
        <ChevronDownIcon v-if="canChoose" class="h-4 w-4 shrink-0 text-content-muted" />
      </p>
      <p
        class="flex items-center gap-1.5 text-xs leading-tight text-content-muted"
        data-testid="livestack-status"
      >
        <span class="h-2 w-2 shrink-0 rounded-full" :class="statusDot" />
        <span class="truncate tabular-nums">{{ details }}</span>
      </p>
    </div>
    <!-- The native list lies over both lines, so all of it can be tapped -->
    <select
      v-if="canChoose"
      :value="store.selectedTarget?.label"
      class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      :aria-label="t('plugins.livestack.target')"
      data-testid="livestack-target-select"
      @change="store.choose({ target: $event.target.value })"
    >
      <option v-for="{ label } in store.activeTargets" :key="label" :value="label">
        {{ label }}
      </option>
    </select>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import { useLivestackStore } from '../store/livestackStore.js';

const store = useLivestackStore();
const { t, locale } = useI18n();

const canChoose = computed(() => store.activeTargets.length > 1);

const statusDot = computed(
  () =>
    ({ running: 'bg-status-ok', waiting: 'bg-status-warn animate-pulse' })[store.status] ??
    'bg-line-strong'
);

const statusText = computed(() => {
  if (store.status === 'waiting') return t('plugins.livestack.status.waiting');
  if (store.status === 'running') return t('plugins.livestack.status.running');
  return t('plugins.livestack.status.stopped');
});

const frames = computed(() => {
  const count = store.selectedStack?.count;
  if (typeof count === 'number') return t('plugins.livestack.frames', { count }, count);
  // A color stack counts its three channels
  const channels = typeof count === 'string' ? count.split('|').map((part) => part.trim()) : [];
  if (channels.length !== 3) return '';
  return `R ${channels[0]} / G ${channels[1]} / B ${channels[2]}`;
});

const updatedAt = computed(() => {
  const time = store.selectedStack?.updatedAt;
  if (!time) return '';
  return new Date(time).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' });
});

const details = computed(() =>
  [statusText.value, frames.value, updatedAt.value].filter(Boolean).join(' · ')
);
</script>
