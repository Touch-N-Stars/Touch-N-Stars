<template>
  <div>
    <ItemShell :item="item" />
    <!-- The app's own page is switched off at first, so the stack would run unseen -->
    <div
      v-if="viewIsOff && !unref(readOnly)"
      class="mt-2 flex flex-wrap items-center gap-2 text-xs text-content-muted"
      data-testid="livestack-view-off"
    >
      <span class="min-w-40 flex-1">{{
        $t('components.sequence.items.startLivestacking.viewOff')
      }}</span>
      <button
        type="button"
        class="tns-btn-secondary w-auto! px-3!"
        @click.stop="pluginStore.togglePlugin('livestack', true)"
      >
        {{ $t('common.enable') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, unref } from 'vue';
import { usePluginStore } from '@/store/pluginStore';
import ItemShell from './ItemShell.vue';

defineProps({
  item: { type: Object, required: true },
});

// The rows of the flow only show, and are buttons themselves
const readOnly = inject('sequenceReadOnly', false);
const pluginStore = usePluginStore();
const viewIsOff = computed(
  () => pluginStore.plugins.find((plugin) => plugin.id === 'livestack')?.enabled === false
);
</script>
