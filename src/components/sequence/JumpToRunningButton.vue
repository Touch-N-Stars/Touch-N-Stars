<template>
  <!-- Only there while the running step is out of sight. Upright it docks above the control
       strip and, in the flow view, above its folded sheet bar; sideways, where height is
       short, beside the strip. -->
  <button
    v-if="direction"
    type="button"
    data-testid="sequence-jump-to-running"
    class="tns-btn-secondary w-auto! fixed z-10 rounded-full! border-accent! px-4! text-sm! shadow-lg"
    :class="{ 'right-3': !isLandscape }"
    :style="isLandscape ? BESIDE_STRIP : ABOVE_STRIP"
    @click="jump"
  >
    <ArrowUpIcon v-if="direction === 'up'" class="w-4 h-4 shrink-0" aria-hidden="true" />
    <ArrowDownIcon v-else class="w-4 h-4 shrink-0" aria-hidden="true" />
    {{ $t('components.sequence.jumpToRunning') }}
  </button>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useEventListener, useResizeObserver } from '@vueuse/core';
import { ArrowDownIcon, ArrowUpIcon } from '@heroicons/vue/24/outline';
import { useOrientation } from '@/composables/useOrientation';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { outOfSight, runningStep, runningTarget } from '@/utils/sequenceFlow';

const ABOVE_STRIP = {
  bottom:
    'calc(var(--above-statusbar) + var(--status-panel-height) + var(--seq-controls-height, 4.75rem) + var(--seq-sheet-bar-height, 0px) + 0.5rem)',
};
// The strip is 21.5rem wide sideways (w-86 in controlSequence.vue).
const BESIDE_STRIP = {
  bottom: 'calc(var(--above-statusbar) + var(--status-panel-height) + 0.625rem)',
  left: 'calc(var(--nav-offset) + 22rem)',
  maxWidth: 'calc(100vw - var(--nav-offset) - 22.75rem)',
};

const props = defineProps({
  viewMode: { type: String, required: true },
});

const store = useSequenceV2Store();
const { isLandscape } = useOrientation();
const direction = ref(null);

// The simple view has no single steps, so there the card of the running target counts.
const running = computed(() =>
  props.viewMode === 'simple' ? runningTarget(store.data) : runningStep(store.data)
);

const ATTRIBUTES = {
  simple: 'data-sequence-target',
  flow: 'data-flow-id',
  full: 'data-sequence-item',
};

function findElement() {
  const id = running.value?.Id;
  if (!id) return null;
  return document.querySelector(`[${ATTRIBUTES[props.viewMode]}="${CSS.escape(id)}"]`);
}

// What the fixed bars leave free: the page's scroll padding on top, the control strip below.
function freeArea() {
  const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const strip = document.querySelector('[data-sequence-controls]')?.getBoundingClientRect();
  return { top, bottom: strip?.height ? strip.top : window.innerHeight };
}

function update() {
  if (!running.value) {
    direction.value = null;
    return;
  }
  const element = findElement();
  // Folded away: it can still be opened, except in the simple view, which has no folds.
  if (!element) {
    direction.value = props.viewMode === 'simple' ? null : 'down';
    return;
  }
  direction.value = outOfSight(element.getBoundingClientRect(), freeArea());
}

async function jump() {
  if (!running.value) return;
  if (props.viewMode !== 'simple') store.unfoldAround(running.value.Id);
  await nextTick();
  const element = findElement();
  if (!element) return;
  const { top, bottom } = freeArea();
  // Something taller than the free area starts at its top; a single step lands in the middle.
  const block = element.offsetHeight > (bottom - top) / 2 ? 'start' : 'center';
  element.scrollIntoView({ block, behavior: 'smooth' });
}

let frame = null;
function scheduleUpdate() {
  frame ??= requestAnimationFrame(() => {
    frame = null;
    update();
  });
}

useEventListener(window, ['scroll', 'resize'], scheduleUpdate, { passive: true });
// Folding, an opened editor or a loaded chart move the step without a scroll.
useResizeObserver(document.body, scheduleUpdate);
watch([() => running.value?.Id, () => props.viewMode], scheduleUpdate, { flush: 'post' });
onMounted(scheduleUpdate);
</script>
