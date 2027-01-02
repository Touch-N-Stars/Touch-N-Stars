<template>
  <!-- The HFR of the night over time. The line follows the filter of the newest picture; other
       filters focus differently, so they only show as grey dots. Lower = sharper. -->
  <section
    class="tns-stat-tile flex-row! items-stretch gap-3"
    :class="poor ? 'tns-stat-tile-warn' : ''"
    data-testid="overview-hfr"
  >
    <router-link
      to="/overview?tab=history"
      class="flex w-24 shrink-0 flex-col justify-center gap-0.5"
    >
      <span class="tns-stat-label">
        {{ [$t('components.simpleMode.cockpit.hfr'), current].filter(Boolean).join(' · ') }}
      </span>
      <span class="text-lg font-bold text-content tabular-nums">
        {{ hfr ? fmt(hfr.hfr) : '–' }}
      </span>
      <span class="text-xs leading-tight text-content-muted">
        {{ starless ? $t('components.overview.noStars') : focusQuality.word }}
      </span>
    </router-link>

    <div v-if="points.length >= 2" class="flex min-w-0 flex-1 flex-col gap-1">
      <div ref="plot" class="relative h-24 touch-pan-y" @pointerdown="pick" @pointermove="pick">
        <svg
          v-if="width"
          :width="width"
          :height="HEIGHT"
          class="absolute inset-0"
          role="img"
          :aria-label="$t('components.simpleMode.live.trendTitle', { count: points.length })"
          @pointerleave="$event.pointerType === 'mouse' && (picked = null)"
        >
          <g v-for="tick in axis.ticks" :key="tick">
            <line :x1="LEFT" :x2="width" :y1="y(tick)" :y2="y(tick)" stroke="var(--color-line)" />
            <text
              :x="LEFT - 6"
              :y="y(tick) + 3"
              text-anchor="end"
              class="fill-content-muted text-[10px] tabular-nums"
            >
              {{ fmt(tick, 1) }}
            </text>
          </g>
          <circle
            v-for="point in others"
            :key="point.atMs"
            :cx="x(point.atMs)"
            :cy="y(point.hfr)"
            r="2"
            class="fill-content-faint"
          />
          <polyline
            :points="line.map((point) => `${x(point.atMs)},${y(point.hfr)}`).join(' ')"
            fill="none"
            stroke="var(--color-accent)"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
          <circle
            v-if="line.length"
            :cx="x(line.at(-1).atMs)"
            :cy="y(line.at(-1).hfr)"
            r="4"
            fill="var(--color-accent)"
            stroke="var(--color-surface-2)"
            stroke-width="2"
          />
          <template v-if="picked">
            <line
              :x1="x(picked.atMs)"
              :x2="x(picked.atMs)"
              y1="0"
              :y2="HEIGHT"
              stroke="var(--color-content-muted)"
            />
            <circle
              :cx="x(picked.atMs)"
              :cy="y(picked.hfr)"
              r="4"
              class="fill-content"
              stroke="var(--color-surface-2)"
              stroke-width="2"
            />
          </template>
        </svg>
        <span
          v-if="picked"
          class="pointer-events-none absolute top-0 whitespace-nowrap rounded-chip bg-surface-1 px-2 py-0.5 text-xs text-content tabular-nums"
          :style="
            x(picked.atMs) > width / 2
              ? { right: `${width - x(picked.atMs) + 8}px` }
              : { left: `${x(picked.atMs) + 8}px` }
          "
          data-testid="overview-hfr-value"
        >
          {{ [clock(picked.atMs), picked.filter, fmt(picked.hfr)].filter(Boolean).join(' · ') }}
        </span>
      </div>
      <div
        class="flex justify-between gap-2 text-[10px] leading-tight text-content-muted tabular-nums"
        :style="{ paddingLeft: `${LEFT}px` }"
      >
        <span>{{ clock(points[0].atMs) }}</span>
        <span v-if="others.length" class="truncate">{{ $t('components.overview.hfrOthers') }}</span>
        <span>{{ clock(points.at(-1).atMs) }}</span>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { onClickOutside, useElementSize } from '@vueuse/core';
import { fmt, useImagingQuality } from '@/composables/useImagingQuality';
import { hfrAxis } from '@/utils/simpleMode';

const props = defineProps({
  /** From hfrOfNight(), oldest first */
  points: { type: Array, required: true },
});

const { focusQuality, hfr, starless } = useImagingQuality();
const poor = computed(() => focusQuality.value.level === 'poor');

const current = computed(() => props.points.at(-1)?.filter ?? '');
const line = computed(() => props.points.filter(({ filter }) => filter === current.value));
const others = computed(() => props.points.filter(({ filter }) => filter !== current.value));

const HEIGHT = 96; // h-24
const LEFT = 30; // the tick labels
const PAD = 6; // the marks stay whole at the edges
const plot = ref(null);
const { width } = useElementSize(plot);

const axis = computed(() => hfrAxis(props.points.map((point) => point.hfr)));
const y = (value) => {
  const { min, max } = axis.value;
  return HEIGHT - PAD - ((value - min) / (max - min)) * (HEIGHT - 2 * PAD);
};
const x = (atMs) => {
  const from = props.points[0].atMs;
  const span = props.points.at(-1).atMs - from || 1;
  return LEFT + PAD + ((atMs - from) / span) * (width.value - LEFT - 2 * PAD);
};
const clock = (atMs) => new Date(atMs).toLocaleTimeString([], { timeStyle: 'short' });

// The picture nearest to the finger or the mouse. After a tap it stays until a tap elsewhere.
const picked = ref(null);
function pick(event) {
  const at = event.clientX - plot.value.getBoundingClientRect().left;
  picked.value = props.points.reduce((best, point) =>
    Math.abs(x(point.atMs) - at) < Math.abs(x(best.atMs) - at) ? point : best
  );
}
onClickOutside(plot, () => (picked.value = null));
</script>
