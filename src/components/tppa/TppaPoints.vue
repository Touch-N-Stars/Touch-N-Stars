<template>
  <!-- The three points on the way of the RA axis -->
  <svg viewBox="0 0 220 64" class="mx-auto block w-full max-w-72" aria-hidden="true">
    <path
      d="M30 46Q110 2 190 46"
      class="fill-none stroke-line-strong"
      stroke-width="2.5"
      stroke-dasharray="1 7"
      stroke-linecap="round"
    />
    <g v-for="(point, index) in POINTS" :key="index">
      <circle
        v-if="index + 1 === current"
        :cx="point.x"
        :cy="point.y"
        r="18"
        class="fill-none stroke-accent"
        stroke-opacity="0.35"
        stroke-width="3"
      />
      <circle
        :cx="point.x"
        :cy="point.y"
        r="13"
        stroke-width="1.5"
        :class="
          index + 1 < current
            ? 'fill-status-ok stroke-status-ok'
            : index + 1 === current
              ? 'fill-accent-action stroke-accent'
              : 'fill-surface-2 stroke-line-strong'
        "
      />
      <path
        v-if="index + 1 < current"
        :d="`M${point.x - 5} ${point.y}l4 4 7-8`"
        class="fill-none stroke-ground"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <text
        v-else
        :x="point.x"
        :y="point.y + 4"
        text-anchor="middle"
        font-size="12"
        font-weight="700"
        :class="index + 1 === current ? 'fill-white' : 'fill-content-muted'"
      >
        {{ index + 1 }}
      </text>
    </g>
  </svg>
</template>

<script setup>
// 0 before the start, and while it is not known
defineProps({ current: { type: Number, default: 0 } });

const POINTS = [
  { x: 30, y: 44 },
  { x: 110, y: 24 },
  { x: 190, y: 44 },
];
</script>
