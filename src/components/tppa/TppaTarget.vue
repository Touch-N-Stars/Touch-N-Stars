<template>
  <!-- The rings stay where they are, so the way to the center is what one sees -->
  <svg viewBox="-104 -104 208 208" class="block w-full" aria-hidden="true">
    <circle r="100" class="fill-surface-1 stroke-line-strong" />
    <path d="M0-100V100M-100 0H100" class="stroke-line-strong" stroke-width="0.7" />
    <g v-for="ring in rings" :key="ring.label">
      <circle
        :r="ring.radius"
        :class="ring.goal ? 'stroke-status-ok fill-status-ok' : 'fill-none stroke-line-strong'"
        :stroke-width="ring.goal ? 1.6 : 1"
        :fill-opacity="ring.goal ? (good ? 0.4 : 0.15) : undefined"
      />
      <text
        :x="ring.radius * 0.707 + 2"
        :y="ring.radius * 0.707 + 8"
        font-size="8"
        :class="ring.goal ? 'fill-status-ok' : 'fill-content-muted'"
      >
        {{ ring.label }}
      </text>
    </g>

    <polyline
      v-if="way.length > 1"
      :points="way.map(({ x, y }) => `${x},${y}`).join(' ')"
      class="fill-none stroke-accent"
      stroke-width="1.5"
      stroke-opacity="0.5"
      stroke-dasharray="1.5 3.5"
      stroke-linecap="round"
    />
    <circle
      v-for="(point, index) in way.slice(0, -1)"
      :key="index"
      :cx="point.x"
      :cy="point.y"
      r="2.2"
      class="fill-accent"
      fill-opacity="0.5"
    />
    <path
      v-if="arrow"
      :d="arrow"
      class="fill-none stroke-content"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <circle
      v-if="dot"
      :cx="dot.x"
      :cy="dot.y"
      r="6"
      class="stroke-ground"
      :class="good ? 'fill-status-ok' : 'fill-accent'"
      stroke-width="1.5"
      data-testid="tppa-dot"
    />
  </svg>
</template>

<script setup>
import { computed } from 'vue';
import { TARGET_RINGS, targetPosition, targetRadius } from '@/utils/tppaRun';

const props = defineProps({
  measurement: { type: Object, required: true },
  trail: { type: Array, default: () => [] },
  southern: { type: Boolean, default: false },
  good: { type: Boolean, default: false },
});

const SIZE = 100;
const place = (measurement) => {
  const { x, y } = targetPosition(measurement, props.southern);
  return { x: x * SIZE, y: y * SIZE };
};

const rings = TARGET_RINGS.map((arcmin, index) => ({
  radius: targetRadius(arcmin) * SIZE,
  label: arcmin < 60 ? `${arcmin}′` : `${arcmin / 60}°`,
  goal: index === 0,
}));

const dot = computed(() => place(props.measurement));
const way = computed(() => [...props.trail.map(place), dot.value]);

// From the dot to the edge of the goal, as long as there is room for it
const arrow = computed(() => {
  const { x, y } = dot.value;
  const distance = Math.hypot(x, y);
  const [from, to] = [distance - 10, rings[0].radius + 3];
  if (props.good || from - to < 8) return '';
  const at = (radius, sideways = 0) => {
    const [ux, uy] = [x / distance, y / distance];
    return `${(ux * radius - uy * sideways).toFixed(1)} ${(uy * radius + ux * sideways).toFixed(1)}`;
  };
  return `M${at(from)}L${at(to)}M${at(to + 6, 4.5)}L${at(to)}L${at(to + 6, -4.5)}`;
});
</script>
