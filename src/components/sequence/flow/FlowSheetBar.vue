<template>
  <!-- The detail sheet folded down or closed: only its title bar is left, docked above the
       floating sequence controls so Start/Stop stay reachable. No backdrop - the flow above
       stays tappable. A tap on the bar opens the sheet again, its X drops the selection.
       z-10 like the control strip, not a modal layer: the strip's own dialogs (files, reset,
       overwrite) must cover the bar. -->
  <Teleport to="body">
    <div
      class="fixed z-10 flex items-center gap-1 rounded-card border border-line bg-surface-1 shadow-lg pl-3 pr-1"
      :class="isLandscape ? 'left-(--nav-offset) right-3' : 'left-3 right-3'"
      :style="{ bottom: BAR_BOTTOM }"
    >
      <button
        type="button"
        class="flex-1 min-w-0 min-h-touch flex items-center gap-2 text-left"
        :aria-label="$t('components.sequence.flow.expand')"
        @click="emit('expand')"
      >
        <FlowKindBadge :kind="kind" />
        <span class="flex-1 min-w-0 font-semibold text-content truncate">{{ name }}</span>
        <ChevronUpIcon class="w-5 h-5 shrink-0 text-content-muted" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="w-touch h-touch shrink-0 flex items-center justify-center rounded text-content-muted hover:text-content"
        :aria-label="$t('common.close')"
        @click="emit('close')"
      >
        <XMarkIcon class="w-5 h-5" />
      </button>
    </div>
  </Teleport>
</template>

<script setup>
import { onBeforeUnmount, onMounted } from 'vue';
import { ChevronUpIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useOrientation } from '@/composables/useOrientation';
import FlowKindBadge from './FlowKindBadge.vue';

// Above the sequence controls (controlSequence.vue): they sit at the same anchor and publish
// their real height. The fallback is one row of buttons. The bar keeps a small gap on top.
const BAR_BOTTOM =
  'calc(var(--above-statusbar) + var(--status-panel-height) + var(--seq-controls-height, 4.75rem) + 0.5rem)';

defineProps({
  kind: { type: String, required: true },
  name: { type: String, default: '' },
});

const emit = defineEmits(['expand', 'close']);

const { isLandscape } = useOrientation();

// What docks above the strip (JumpToRunningButton.vue) moves up by the bar and its gap.
const root = document.documentElement;
onMounted(() => root.style.setProperty('--seq-sheet-bar-height', '3.625rem'));
onBeforeUnmount(() => root.style.removeProperty('--seq-sheet-bar-height'));
</script>
