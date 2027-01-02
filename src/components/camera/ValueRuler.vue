<template>
  <!-- The marks scroll below a fixed pointer, like the dial of a camera -->
  <div class="relative">
    <div
      ref="scroller"
      class="ruler overflow-x-auto touch-pan-x select-none cursor-grab active:cursor-grabbing"
      role="slider"
      tabindex="0"
      :aria-label="label"
      :aria-valuemin="stops[0]?.value"
      :aria-valuemax="stops.at(-1)?.value"
      :aria-valuenow="modelValue"
      @scroll="onScroll"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
      @touchstart.passive="startTouch"
      @touchend.passive="touching = false"
      @touchcancel.passive="touching = false"
      @wheel.prevent="onWheel"
      @keydown="onKeydown"
      @click="onClick"
    >
      <svg :width="trackWidth" height="52" class="block max-w-none text-content-muted">
        <path :d="marks" stroke="currentColor" stroke-width="2" />
        <text
          v-for="{ value, x } in numbers"
          :key="value"
          :x="x"
          y="46"
          text-anchor="middle"
          fill="currentColor"
          class="text-xs"
        >
          {{ value }}
        </text>
      </svg>
    </div>
    <div
      class="pointer-events-none absolute left-1/2 top-0 h-7 w-0.5 -translate-x-1/2 rounded-full bg-accent"
    ></div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useElementSize } from '@vueuse/core';
import { useHaptics } from '@/composables/useHaptics';

const props = defineProps({
  modelValue: { type: [Number, String], default: null },
  // From utils/captureStops.js, sorted; the current value has to be among them
  stops: { type: Array, required: true },
  spacing: { type: Number, default: 10 },
  label: { type: String, required: true },
});
const emit = defineEmits(['update:modelValue']);

const SETTLE_MS = 140;
const MARK_HEIGHT = [10, 16, 24];

const { selectionStart, selectionTick, selectionEnd } = useHaptics();
const scroller = ref(null);
const { width } = useElementSize(scroller);

const index = computed(() => props.stops.findIndex(({ value }) => value === props.modelValue));
const trackWidth = computed(() => width.value + (props.stops.length - 1) * props.spacing);
const xOf = (i) => width.value / 2 + i * props.spacing;
const marks = computed(() =>
  props.stops.map(({ level }, i) => `M${xOf(i)} 2v${MARK_HEIGHT[level]}`).join('')
);
const numbers = computed(() =>
  props.stops
    .map(({ value, level }, i) => ({ value, level, x: xOf(i) }))
    .filter(({ level }) => level === 2)
);

// Only a hand on the ruler changes the value. Scroll events also come from the layout (a turned
// phone, the first rendering), and those must never set the camera.
const inUse = ref(false);
const touching = ref(false);
let settleTimer = null;

function begin() {
  clearTimeout(settleTimer);
  if (inUse.value) return;
  inUse.value = true;
  selectionStart();
}

function settleSoon() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    if (touching.value || drag) return settleSoon();
    inUse.value = false;
    selectionEnd();
    alignTo(index.value);
  }, SETTLE_MS);
}
onBeforeUnmount(() => clearTimeout(settleTimer));

function alignTo(i, behavior = 'auto') {
  if (i >= 0) scroller.value?.scrollTo({ left: i * props.spacing, behavior });
}

function select(i) {
  const stop = props.stops[Math.min(Math.max(i, 0), props.stops.length - 1)];
  if (!stop || stop.value === props.modelValue) return;
  selectionTick();
  emit('update:modelValue', stop.value);
}

function onScroll() {
  if (!inUse.value) return;
  select(Math.round(scroller.value.scrollLeft / props.spacing));
  settleSoon();
}

watch(
  [index, trackWidth],
  () => {
    if (!inUse.value) alignTo(index.value);
  },
  { flush: 'post' }
);

function startTouch() {
  touching.value = true;
  begin();
}

// Fingers scroll by themselves; a mouse has to drag
let drag = null;
let dragged = false;
function onPointerDown(event) {
  dragged = false;
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  begin();
  drag = { x: event.clientX, left: scroller.value.scrollLeft };
  scroller.value.setPointerCapture(event.pointerId);
}
function onPointerMove(event) {
  if (!drag) return;
  const moved = event.clientX - drag.x;
  if (Math.abs(moved) > 4) dragged = true;
  if (dragged) scroller.value.scrollLeft = drag.left - moved;
}
function onPointerEnd() {
  drag = null;
  if (inUse.value) settleSoon();
}

function onClick(event) {
  if (dragged) return;
  const { left } = scroller.value.getBoundingClientRect();
  const x = event.clientX - left + scroller.value.scrollLeft - width.value / 2;
  begin();
  alignTo(Math.min(Math.max(Math.round(x / props.spacing), 0), props.stops.length - 1), 'smooth');
  settleSoon();
}

function onWheel(event) {
  begin();
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  scroller.value.scrollLeft += delta / 2;
  settleSoon();
}

function onKeydown(event) {
  const step = {
    ArrowLeft: -1,
    ArrowDown: -1,
    ArrowRight: 1,
    ArrowUp: 1,
    PageDown: -10,
    PageUp: 10,
  }[event.key];
  if (!step) return;
  event.preventDefault();
  select(index.value + step);
}
</script>

<style scoped>
.ruler {
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  mask-image: linear-gradient(to right, transparent, #000 18%, #000 82%, transparent);
}
.ruler::-webkit-scrollbar {
  display: none;
}
</style>
