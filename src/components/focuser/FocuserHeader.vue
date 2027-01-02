<template>
  <!-- Where the focuser stands and what it does; the values of the device itself on a tap -->
  <div class="min-w-0" data-testid="focuser-header">
    <component
      :is="hasMore ? 'button' : 'div'"
      :type="hasMore ? 'button' : undefined"
      class="flex min-h-10 w-full items-center gap-2 px-1 text-left"
      :aria-expanded="hasMore ? showMore : undefined"
      @click="showMore = !showMore"
    >
      <span class="text-2xl font-bold leading-none tabular-nums text-content">
        {{ store.focuserInfo.Position }}
      </span>
      <span v-if="temperature" class="text-sm tabular-nums text-content-muted">
        {{ temperature }}
      </span>
      <span class="ml-auto flex min-w-0 items-center gap-1.5 text-sm font-semibold text-content">
        <span class="tns-dot" :class="state.dot"></span>
        <span class="truncate">{{ state.text }}</span>
      </span>
      <ChevronDownIcon
        v-if="hasMore"
        class="h-4 w-4 shrink-0 text-content-muted transition-transform"
        :class="{ 'rotate-180': showMore }"
      />
    </component>
    <div v-if="hasMore && showMore" class="tns-card mt-1 flex flex-col gap-3 p-3!">
      <infoFocuser />
      <setFocuserReverse v-if="store.isPINS" />
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import infoFocuser from './infoFocuser.vue';
import setFocuserReverse from './settings/setFocuserReverse.vue';
import { useFocuserStore } from '@/store/focuserStore';
import { apiStore } from '@/store/store';

const { t } = useI18n();
const store = apiStore();
const focuserStore = useFocuserStore();
const showMore = ref(false);

const hasMore = computed(() => store.isPINS && !!focuserStore.focuserSettings);

const temperature = computed(() => {
  const value = store.focuserInfo.Temperature;
  return typeof value === 'number' && !isNaN(value) ? `${value.toFixed(1)} °C` : '';
});

const state = computed(() => {
  if (store.isPINS && focuserStore.focuserSettings?.IsStalled) {
    return { text: t('components.focuser.IsStalled'), dot: 'bg-status-danger' };
  }
  if (store.focuserAfInfo?.autofocus_running) {
    return { text: t('components.focuser.autofocus_active'), dot: 'bg-status-ok animate-pulse' };
  }
  if (store.focuserInfo.IsMoving) {
    return { text: t('components.focuser.moving'), dot: 'bg-status-ok animate-pulse' };
  }
  return { text: t('components.focuser.ready'), dot: 'bg-line-strong' };
});
</script>
