<template>
  <!-- Tap or drag vertically to resize the bottom drawer. -->
  <button
    type="button"
    class="relative flex items-center justify-center flex-1 min-w-0 h-touch flex-col gap-1 cursor-ns-resize touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
    :title="label"
    :aria-label="label"
    :aria-expanded="stage === 'compact' || stage === 'expanded'"
    data-testid="guide-graph-grip"
    @click="onClick"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="origin = null"
    @pointercancel="origin = null"
    @lostpointercapture="origin = null"
    @keydown.up.prevent="statusBarStore.stepGraphStage(1)"
    @keydown.down.prevent="statusBarStore.stepGraphStage(-1)"
  >
    <span class="shrink-0 rounded-full bg-content-faint h-1 w-10" />
    <slot />
  </button>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useStatusBarStore } from '@/store/statusBarStore';

const DRAG_STEP_PX = 40;

const { t } = useI18n();
const statusBarStore = useStatusBarStore();
const stage = computed(() => statusBarStore.graphStage);
const label = computed(() => {
  if (stage.value === 'minimal') return t('components.guider.graphPanel.show');
  if (stage.value === 'compact') return t('components.guider.graphPanel.enlarge');
  return t('components.guider.graphPanel.shrink');
});

let origin = null;
let dragged = false;

function onPointerDown(event) {
  origin = event.clientY;
  dragged = false;
  event.currentTarget.setPointerCapture(event.pointerId);
}

function onPointerMove(event) {
  if (origin === null) return;
  const distance = origin - event.clientY;
  if (Math.abs(distance) < DRAG_STEP_PX) return;
  origin = event.clientY;
  dragged = true;
  statusBarStore.stepGraphStage(Math.sign(distance));
}

function onClick(event) {
  // A drag ends with a click as well; one from the keyboard has no detail.
  if (dragged && event.detail > 0) return;
  statusBarStore.setGraphStage(stage.value === 'compact' ? 'expanded' : 'compact');
}
</script>
