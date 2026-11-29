<template>
  <div
    class="tns-card text-content"
    :class="toolbarInChart ? 'p-2! flex flex-col min-h-full' : 'p-3'"
  >
    <!-- Toolbar + chart. With toolbarInChart the toolbar floats over the top of the
         chart (which then fills the card's height) instead of taking its own row. -->
    <div :class="toolbarInChart ? 'relative flex flex-col flex-1' : ''">
      <!-- Toolbar: one row when wide; on narrow panels each group gets its own row
         of equal-width buttons instead of wrapping at random. -->
      <div
        ref="toolbarElement"
        :class="
          toolbarInChart
            ? 'absolute top-1 left-1 right-1 z-10 pointer-events-none'
            : '@container mb-2'
        "
      >
        <div class="flex flex-wrap items-center" :class="toolbarInChart ? 'gap-1' : 'gap-1.5'">
          <div :class="groupClass">
            <button type="button" :class="btnClass(false)" :disabled="!ready" @click="onAuto">
              {{ t('components.helpers.histogram.auto') }}
            </button>
            <button type="button" :class="btnClass(false)" :disabled="!ready" @click="onLinear">
              {{ t('components.helpers.histogram.linear') }}
            </button>
            <button type="button" :class="btnClass(false)" :disabled="!ready" @click="onReset">
              {{ t('components.helpers.histogram.reset') }}
            </button>
            <template v-if="isColor">
              <span
                :class="[inlineOnlyClass, 'w-px h-6 bg-line-strong mx-0.5']"
                aria-hidden="true"
              ></span>
              <button
                type="button"
                :class="btnClass(entry.linked)"
                :disabled="!ready"
                :title="t('components.helpers.histogram.linkedHint')"
                @click="toggleLinked"
              >
                {{ t('components.helpers.histogram.linked') }}
              </button>
            </template>
          </div>

          <div v-if="isColor && !entry.linked" :class="groupClass">
            <button
              v-for="(label, c) in CHANNEL_LABELS"
              :key="label"
              type="button"
              :class="[btnClass(activeChannel === c), CHANNEL_TEXT[c]]"
              @click="activeChannel = c"
            >
              {{ label }}
            </button>
          </div>

          <span :class="[inlineOnlyClass, 'flex-1']"></span>
          <div :class="groupClass">
            <button type="button" :class="btnClass(logScale)" @click="logScale = !logScale">
              {{ t('components.helpers.histogram.log') }}
            </button>
            <button
              v-if="!lockFullRange"
              type="button"
              :class="btnClass(fullRange)"
              @click="fullRange = !fullRange"
            >
              {{ t('components.helpers.histogram.fullRange') }}
            </button>
            <button
              v-if="collapsibleStats"
              type="button"
              :class="btnClass(statsOpen)"
              :disabled="!ready"
              @click="toggleStats"
            >
              {{ t('components.helpers.histogram.statistics') }}
            </button>
          </div>
        </div>
      </div>

      <!-- Chart with draggable black / midtone / white points -->
      <div
        ref="wrapperElement"
        class="relative rounded border border-line-strong bg-surface-1 overflow-hidden touch-none select-none"
        :class="toolbarInChart ? 'flex-1' : ''"
        :style="toolbarInChart ? { minHeight: height } : { height }"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <canvas ref="canvasElement" class="absolute inset-0 w-full h-full"></canvas>

        <template v-if="ready">
          <div
            v-for="thumb in thumbs"
            :key="thumb.key"
            class="absolute top-0 h-full pointer-events-none"
            :style="{ left: `${thumb.pct}%` }"
          >
            <div
              class="absolute top-0 h-full -translate-x-1/2 border-l-2"
              :class="[thumb.border, thumb.outside ? 'border-dashed opacity-60' : '']"
            ></div>
            <span
              class="absolute -translate-x-1/2 text-[10px] font-bold leading-none px-0.5 rounded bg-surface-1/80"
              :class="[thumb.text, toolbarInChart ? 'bottom-0.5' : 'top-0.5']"
              >{{ thumb.label }}</span
            >
          </div>
        </template>

        <div
          v-if="!ready"
          class="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-content-faint"
        >
          <svg
            v-if="status === 'loading'"
            class="w-5 h-5 mr-2 animate-spin text-accent"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              class="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              stroke-width="4"
            />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
          </svg>
          <span>{{ statusText }}</span>
        </div>
      </div>
    </div>

    <!-- Axis range and point values in ADU -->
    <div
      v-if="ready"
      class="mt-1 flex items-center justify-between gap-2 text-[10px] font-mono text-content-faint"
    >
      <span>{{ view.lo }}</span>
      <span class="truncate">
        <span class="text-red-400 font-bold" :title="t('components.helpers.histogram.blackPoint')"
          >S</span
        >
        {{ toAdu(editLevels.black) }}
        <span
          class="text-green-400 font-bold ml-2"
          :title="t('components.helpers.histogram.midtones')"
          >M</span
        >
        {{ toAdu(midpointPosition) }}
        <span
          class="text-content font-bold ml-2"
          :title="t('components.helpers.histogram.whitePoint')"
          >W</span
        >
        {{ toAdu(editLevels.white) }}
      </span>
      <span>{{ view.hi - 1 }}</span>
    </div>

    <!-- Older plugin: histogram and stretch run on the 8-bit preview JPEG -->
    <div v-if="ready && entry.meta.displayImage" class="mt-1 text-[10px] text-status-warn">
      {{ t('components.helpers.histogram.displayImageHint') }}
    </div>

    <!-- Exact statistics of the full-resolution raw data -->
    <div v-if="ready && showStats" class="mt-2 overflow-x-auto">
      <table class="w-full text-xs font-mono tabular-nums">
        <thead>
          <tr class="text-content-faint text-left">
            <th v-if="isColor" class="font-normal pr-2"></th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.mean') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.median') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.mad') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.min') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.max') }}</th>
            <th class="font-normal">{{ t('components.helpers.histogram.clipped') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(s, c) in entry.stats" :key="c">
            <td v-if="isColor" class="pr-2 font-bold" :class="CHANNEL_TEXT[c]">
              {{ CHANNEL_LABELS[c] }}
            </td>
            <td class="pr-2">{{ s.mean.toFixed(1) }}</td>
            <td class="pr-2">{{ s.median }}</td>
            <td class="pr-2">{{ s.mad }}</td>
            <td
              class="pr-2 whitespace-nowrap"
              :title="t('components.helpers.histogram.pixelCount', { count: countAt(c, s.min) })"
            >
              {{ s.min }}
              <span class="text-content-faint">×{{ formatCount(countAt(c, s.min)) }}</span>
            </td>
            <td
              class="pr-2 whitespace-nowrap"
              :title="t('components.helpers.histogram.pixelCount', { count: countAt(c, s.max) })"
            >
              {{ s.max }}
              <span class="text-content-faint">×{{ formatCount(countAt(c, s.max)) }}</span>
            </td>
            <td class="whitespace-nowrap">{{ percent(s.clipLow) }} / {{ percent(s.clipHigh) }}</td>
          </tr>
        </tbody>
      </table>
      <div class="mt-1 text-[10px] text-content-faint">
        {{
          t(
            entry.meta.displayImage
              ? 'components.helpers.histogram.sourceInfoDisplay'
              : 'components.helpers.histogram.sourceInfo',
            {
              width: entry.meta.sourceWidth,
              height: entry.meta.sourceHeight,
              bitDepth: entry.meta.bitDepth,
            }
          )
        }}
      </div>
    </div>

    <!-- Statistics of the loupe's region, measured by the plugin on the full-resolution raw
         data. Shown whenever the loupe is on (independent of the Stats toggle); the rows are
         there before the first touch, so the panel does not grow while the loupe is dragged.
         The chart itself stays the whole image (its levels stretch the whole image); the
         region only gets marks on it (drawRegionMarks). -->
    <div v-if="ready && regionStats" class="mt-2 overflow-x-auto" data-testid="region-stats">
      <div class="flex h-4 items-center gap-2 text-[10px] text-content-faint whitespace-nowrap">
        <span class="flex shrink-0 items-center gap-1 font-semibold text-content">
          <!-- Same shape as the region's marks in the chart above -->
          <svg class="h-2 w-4" viewBox="0 0 16 8" aria-hidden="true">
            <line x1="1" y1="4" x2="15" y2="4" stroke="currentColor" stroke-width="2" />
            <line x1="9" y1="0.5" x2="9" y2="7.5" stroke="currentColor" stroke-width="2" />
          </svg>
          {{ t('components.helpers.histogram.regionTitle') }}
        </span>
        <span
          v-if="regionStatusText"
          class="min-w-0 truncate"
          :class="regionError ? 'text-status-warn' : ''"
        >
          {{ regionStatusText }}
        </span>
        <span v-else-if="regionStats.region" class="font-mono tabular-nums">
          {{
            t('components.helpers.histogram.regionInfo', {
              width: regionStats.region.w,
              height: regionStats.region.h,
              x: regionStats.region.x,
              y: regionStats.region.y,
            })
          }}
        </span>
        <Spinner v-if="regionStats.status === 'loading'" size="sm" class="text-accent" />
      </div>
      <table
        class="mt-0.5 w-full text-xs font-mono tabular-nums transition-opacity"
        :class="regionStats.status === 'loading' && regionRows.length ? 'opacity-60' : ''"
      >
        <thead>
          <tr class="text-content-faint text-left">
            <th class="font-normal pr-2"></th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.mean') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.median') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.mad') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.min') }}</th>
            <th class="font-normal pr-2">{{ t('components.helpers.histogram.max') }}</th>
            <th class="font-normal">{{ t('components.helpers.histogram.clipped') }}</th>
          </tr>
        </thead>
        <tbody v-if="regionRows.length">
          <tr v-for="(row, c) in regionRows" :key="c">
            <td
              class="pr-2 font-bold"
              :class="row.label === 'L' ? 'text-content' : CHANNEL_TEXT[c]"
              :title="t('components.helpers.histogram.regionPixels', { count: row.count })"
            >
              {{ row.label }}
            </td>
            <td class="pr-2">{{ row.mean }}</td>
            <td class="pr-2">{{ row.median }}</td>
            <td class="pr-2">{{ row.mad }}</td>
            <td
              class="pr-2 whitespace-nowrap"
              :title="t('components.helpers.histogram.pixelCount', { count: row.minCount })"
            >
              {{ row.min }}
              <span class="text-content-faint">{{ row.minCountText }}</span>
            </td>
            <td
              class="pr-2 whitespace-nowrap"
              :title="t('components.helpers.histogram.pixelCount', { count: row.maxCount })"
            >
              {{ row.max }}
              <span class="text-content-faint">{{ row.maxCountText }}</span>
            </td>
            <td class="whitespace-nowrap">{{ row.clipped }}</td>
          </tr>
        </tbody>
        <tbody v-else class="text-content-faint">
          <tr v-for="(label, c) in regionChannelLabels(regionStats.channels)" :key="c">
            <td class="pr-2 font-bold">{{ label }}</td>
            <td class="pr-2">–</td>
            <td class="pr-2">–</td>
            <td class="pr-2">–</td>
            <td class="pr-2">–</td>
            <td class="pr-2">–</td>
            <td>–</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Star analysis comes from NINA and needs a saved image -->
    <template v-if="showStats">
      <div
        v-if="extraStats?.Stars || extraStats?.HFR"
        class="mt-1 flex gap-3 text-xs font-mono text-content-faint"
      >
        <span v-if="extraStats.Stars">
          {{ t('components.helpers.histogram.stars') }}
          <span class="text-content">{{ extraStats.Stars }}</span>
        </span>
        <span v-if="extraStats.HFR">
          {{ t('components.helpers.histogram.hfr') }}
          <span class="text-content">{{ Number(extraStats.HFR).toFixed(2) }}</span>
        </span>
      </div>
      <div v-else-if="!saveEnabled" class="mt-2 flex items-center justify-between gap-2">
        <span class="text-xs text-content-faint italic">
          {{ t('components.helpers.histogram.noSaveHint') }}
        </span>
        <button type="button" :class="[btnClass(false), 'flex-none!']" @click="emit('toggle-save')">
          {{ t('components.helpers.histogram.enableSave') }}
        </button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useHistogramStore } from '@/store/histogramStore';
import { maxAdu, mtf } from '@/utils/rawImage/stretch';
import { autoViewRange, binColumns, fullViewRange } from '@/utils/rawImage/histogramView';
import {
  formatCount,
  formatPercent as percent,
  regionChannelLabels,
  regionMarks,
  regionStatsRows,
} from '@/utils/rawImage/regionStats';
import Spinner from '@/components/helpers/Spinner.vue';

const { t } = useI18n();
const histogramStore = useHistogramStore();

const props = defineProps({
  // Key of the image in the histogram store (the URL the view shows).
  imageUrl: {
    type: String,
    default: null,
  },
  height: {
    type: String,
    default: '120px',
  },
  // { Stars, HFR } from NINA's star analysis, optional.
  extraStats: {
    type: Object,
    default: null,
  },
  // Whether NINA saves snapshots; only star analysis depends on it.
  saveEnabled: {
    type: Boolean,
    default: true,
  },
  // Hide the statistics table behind a toolbar toggle, for compact docked layouts.
  collapsibleStats: {
    type: Boolean,
    default: false,
  },
  // Float a compact toolbar over the chart and let the chart fill the card's
  // height, for short docked panels (camera page in landscape).
  toolbarInChart: {
    type: Boolean,
    default: false,
  },
  // Always show the whole ADU range and hide its toggle (flat assistant: the mean has
  // to be judged against the full well, not a zoomed-in window).
  lockFullRange: {
    type: Boolean,
    default: false,
  },
  // Loupe region statistics from useRegionStats: { status, channels, stats, region }, or null
  // to hide the section (loupe off, older plugin, no raw data).
  regionStats: {
    type: Object,
    default: null,
  },
});

const emit = defineEmits(['toggle-save']);

const CHANNEL_LABELS = ['R', 'G', 'B'];
const CHANNEL_TEXT = ['text-red-400', 'text-green-400', 'text-blue-400'];
const CHANNEL_FILL = ['rgba(239,68,68,0.55)', 'rgba(34,197,94,0.55)', 'rgba(59,130,246,0.55)'];
const MONO_FILL = 'rgba(34,211,238,0.7)';
// Loupe region marks: opaque, so they read against the translucent curves.
const CHANNEL_MARK = ['rgb(248,113,113)', 'rgb(74,222,128)', 'rgb(96,165,250)'];
const MONO_MARK = 'rgb(244,244,245)';
// CSS pixels: padding above and below the region marks, and the distance between channels.
const REGION_MARK_PAD = 2;
const REGION_MARK_STEP = 7;
const HIT_RADIUS_PX = 24;

const canvasElement = ref(null);
const wrapperElement = ref(null);
const toolbarElement = ref(null);
const logScale = ref(true);
const fullRange = ref(props.lockFullRange);
const activeChannel = ref(0);
const dragging = ref(null); // 'black' | 'mid' | 'white'

const STATS_OPEN_KEY = 'tns.histogram.statsOpen';
const readStatsOpen = () => {
  try {
    return localStorage.getItem(STATS_OPEN_KEY) === '1';
  } catch {
    return false;
  }
};
const statsOpen = ref(readStatsOpen());
// Statistics table plus NINA's star analysis; always shown unless made collapsible.
const showStats = computed(() => !props.collapsibleStats || statsOpen.value);

const entry = computed(() => histogramStore.getEntry(props.imageUrl));
const status = computed(() => entry.value?.status ?? 'loading');
const ready = computed(() => status.value === 'ready');
const isColor = computed(() => ready.value && entry.value.meta.channels === 3);
const bitDepth = computed(() => entry.value?.meta?.bitDepth ?? 16);

const statusText = computed(() => {
  const key = {
    loading: 'loading',
    unsupported: 'unsupported',
    'no-image': 'noImage',
    'file-not-found': 'fileNotFound',
    'history-mismatch': 'fileNotFound',
    'livestack-save-disabled': 'livestackSaveDisabled',
    'livestack-rgb-unsupported': 'livestackRgbUnsupported',
  }[status.value];
  return t(`components.helpers.histogram.${key ?? 'error'}`);
});

// The levels the sliders edit: the shared ones when linked, else the selected channel's.
const editIndex = computed(() => {
  const levels = entry.value?.levels ?? [];
  return levels.length > 1 ? Math.min(activeChannel.value, levels.length - 1) : 0;
});
const editLevels = computed(
  () => entry.value?.levels?.[editIndex.value] ?? { black: 0, mid: 0.5, white: 1 }
);
// Position (normalised) that the midtone balance maps to 50 % grey.
const midpointPosition = computed(() => {
  const { black, mid, white } = editLevels.value;
  return black + mid * (white - black);
});

const view = computed(() => {
  if (!ready.value) return fullViewRange(16);
  return fullRange.value
    ? fullViewRange(bitDepth.value)
    : autoViewRange(entry.value.cums, entry.value.stats, bitDepth.value);
});

const toAdu = (normalised) => Math.round(normalised * maxAdu(bitDepth.value));
const fromAdu = (adu) => adu / maxAdu(bitDepth.value);
// Pixels of one channel that hold exactly this ADU value, from the full-resolution histogram.
const countAt = (channel, adu) => entry.value?.histograms?.[channel]?.[adu] ?? 0;

const regionRows = computed(() => regionStatsRows(props.regionStats?.stats));
const regionError = computed(() => {
  const status = props.regionStats?.status;
  return !!status && !['idle', 'loading', 'ready'].includes(status);
});
// Hint in the region header instead of the region's size and position.
const regionStatusText = computed(() => {
  if (regionError.value) return t('components.helpers.histogram.regionError');
  if (props.regionStats?.status === 'idle') return t('components.helpers.histogram.regionHint');
  return '';
});

const aduToPct = (adu) => ((adu - view.value.lo) / (view.value.hi - view.value.lo)) * 100;

const thumbs = computed(() => {
  const make = (key, label, normalised, border, text) => {
    const pct = aduToPct(toAdu(normalised));
    return {
      key,
      label,
      pct: Math.min(100, Math.max(0, pct)),
      outside: pct < 0 || pct > 100,
      border,
      text,
    };
  };
  return [
    make('black', 'S', editLevels.value.black, 'border-red-500', 'text-red-400'),
    make('mid', 'M', midpointPosition.value, 'border-green-400', 'text-green-400'),
    make('white', 'W', editLevels.value.white, 'border-gray-200', 'text-content'),
  ];
});

// Narrow: a full-width row whose buttons share the width. Wide: inline, natural size.
// In-chart toolbar: always one inline row of small, see-through buttons.
const groupClass = computed(() =>
  props.toolbarInChart ? 'flex items-center gap-1' : 'flex w-full items-center gap-1.5 @lg:w-auto'
);
// Separator and spacer only make sense when the groups sit inline.
const inlineOnlyClass = computed(() => (props.toolbarInChart ? 'block' : 'hidden @lg:block'));
const btnClass = (active) => [
  'tns-btn-secondary w-auto! min-w-0!',
  props.toolbarInChart
    ? 'min-h-7! px-2! text-[11px]! flex-none pointer-events-auto'
    : 'min-h-9! px-2.5! text-xs! flex-1 @lg:flex-none',
  active
    ? 'bg-accent-action! text-white! border-transparent!'
    : props.toolbarInChart
      ? 'bg-surface-1/70! backdrop-blur-sm'
      : '',
];

// ----------------------------------------------------------------- drawing

const draw = () => {
  const canvas = canvasElement.value;
  const wrapper = wrapperElement.value;
  if (!canvas || !wrapper) return;
  const rect = wrapper.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!ready.value) return;

  const width = canvas.width;
  const height = canvas.height;
  // Room above the curve: the thumb labels, or the floating toolbar (top-1 offset + gap).
  const top =
    (props.toolbarInChart && toolbarElement.value ? toolbarElement.value.offsetHeight + 8 : 14) *
    dpr;
  // While the loupe section is shown, a strip for the region marks sits between that room and
  // the curve, so the curve never runs under them. It appears when the loupe is turned on, not
  // while it is dragged, so the curve does not rescale under the finger.
  const regionStrip = props.regionStats
    ? (REGION_MARK_PAD * 2 + REGION_MARK_STEP * (props.regionStats.channels || 1)) * dpr
    : 0;
  const plotHeight = height - top - regionStrip;
  const { lo, hi } = view.value;
  const cums = entry.value.cums;

  // Linked colour: draw each channel moved by its background offset, so the curves sit on
  // top of each other exactly as the shared levels see them.
  const offsets = entry.value.linked ? entry.value.offsets : [];
  const columns = cums.map((cum, c) => {
    const shift = offsets[c] ?? 0;
    return binColumns(cum, lo + shift, hi + shift, width);
  });
  const scale = (v) => (logScale.value ? Math.log10(1 + v) : v);
  let peak = 0;
  columns.forEach((col) => col.forEach((v) => (peak = Math.max(peak, scale(v)))));
  if (peak <= 0) return;

  ctx.globalCompositeOperation = cums.length > 1 ? 'lighter' : 'source-over';
  columns.forEach((col, c) => {
    ctx.fillStyle = cums.length > 1 ? CHANNEL_FILL[c] : MONO_FILL;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x < width; x++) {
      ctx.lineTo(x, height - (scale(col[x]) / peak) * plotHeight);
      ctx.lineTo(x + 1, height - (scale(col[x]) / peak) * plotHeight);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  });
  ctx.globalCompositeOperation = 'source-over';

  // Transfer curve of the edited levels: where each input value ends up on screen.
  const { black, mid, white } = editLevels.value;
  const range = Math.max(white - black, 1e-9);
  ctx.strokeStyle = 'rgba(250,204,21,0.8)';
  ctx.lineWidth = 1.5 * dpr;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 2) {
    const value = fromAdu(lo + ((hi - lo) * x) / width);
    const y = mtf(mid, Math.min(1, Math.max(0, (value - black) / range)));
    const py = height - y * plotHeight;
    if (x === 0) ctx.moveTo(x, py);
    else ctx.lineTo(x, py);
  }
  ctx.stroke();

  drawRegionMarks(ctx, { width, top, dpr, offsets });
};

// Loupe region on the whole-image axis: per channel a line from min to max with a tick at the
// median, stacked under the top of the plot, shifted like the curves. An arrow at an edge means
// the range goes on beyond the view (e.g. a saturated max while the axis is zoomed in).
const drawRegionMarks = (ctx, { width, top, dpr, offsets }) => {
  const stats = props.regionStats?.stats;
  if (!stats?.length) return;
  const marks = regionMarks(
    stats,
    view.value,
    width,
    offsets.length === stats.length ? offsets : []
  );
  const colors = stats.length > 1 ? CHANNEL_MARK : [MONO_MARK];
  const tick = 3 * dpr;
  const arrow = 4 * dpr;
  ctx.save();
  ctx.globalAlpha = props.regionStats.status === 'loading' ? 0.5 : 1;
  ctx.lineCap = 'round';
  marks.forEach((mark, c) => {
    if (!mark) return;
    const y = top + (REGION_MARK_PAD + REGION_MARK_STEP * (c + 0.5)) * dpr;
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(mark.x0, y);
      ctx.lineTo(Math.max(mark.x1, mark.x0 + dpr), y);
      if (mark.xMedian !== null) {
        ctx.moveTo(mark.xMedian, y - tick);
        ctx.lineTo(mark.xMedian, y + tick);
      }
      ctx.stroke();
      [
        [mark.beyondLow, 0, 1],
        [mark.beyondHigh, width, -1],
      ].forEach(([beyond, edge, dir]) => {
        if (!beyond) return;
        ctx.beginPath();
        ctx.moveTo(edge, y);
        ctx.lineTo(edge + dir * arrow, y - arrow);
        ctx.lineTo(edge + dir * arrow, y + arrow);
        ctx.closePath();
        ctx.fill();
      });
    };
    // Dark outline first, so the marks stay readable on top of the curves.
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 4 * dpr;
    shape();
    ctx.strokeStyle = colors[c];
    ctx.fillStyle = colors[c];
    ctx.lineWidth = 2 * dpr;
    shape();
  });
  ctx.restore();
};

let frame = 0;
const scheduleDraw = () => {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    draw();
  });
};

watch(
  [
    entry,
    () => entry.value?.levels,
    view,
    logScale,
    editIndex,
    () => props.toolbarInChart,
    () => props.regionStats,
  ],
  scheduleDraw,
  {
    deep: true,
  }
);

let resizeObserver = null;
onMounted(() => {
  scheduleDraw();
  if (typeof ResizeObserver !== 'undefined' && wrapperElement.value) {
    resizeObserver = new ResizeObserver(scheduleDraw);
    resizeObserver.observe(wrapperElement.value);
    // A wrapping in-chart toolbar (e.g. R/G/B appearing) moves the curve down.
    if (toolbarElement.value) resizeObserver.observe(toolbarElement.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  if (frame) cancelAnimationFrame(frame);
});

// ----------------------------------------------------------------- dragging

// The handlers sit on the wrapper itself, so event.currentTarget is used instead of the
// template ref, which can briefly be null while the component is re-mounted.
const pointerToNormalised = (element, clientX) => {
  const rect = element.getBoundingClientRect();
  const fraction = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const { lo, hi } = view.value;
  return fromAdu(lo + fraction * (hi - lo));
};

const onPointerDown = (event) => {
  if (!ready.value || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - rect.left;
  let best = null;
  let bestDistance = HIT_RADIUS_PX;
  // Midtone first: on equal distance the first match wins, so the midtone point stays
  // reachable even when black and white are dragged close to it.
  const order = ['mid', 'black', 'white'];
  [...thumbs.value]
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    .forEach((thumb) => {
      const distance = Math.abs((thumb.pct / 100) * rect.width - x);
      if (distance < bestDistance) {
        best = thumb.key;
        bestDistance = distance;
      }
    });
  if (!best) return;
  dragging.value = best;
  event.currentTarget.setPointerCapture?.(event.pointerId);
  event.preventDefault();
};

const onPointerMove = (event) => {
  if (!dragging.value) return;
  const value = pointerToNormalised(event.currentTarget, event.clientX);
  const current = { ...editLevels.value };
  const minGap = 1 / maxAdu(bitDepth.value);

  if (dragging.value === 'black') {
    current.black = Math.min(value, current.white - minGap);
  } else if (dragging.value === 'white') {
    current.white = Math.max(value, current.black + minGap);
  } else {
    const fraction = (value - current.black) / (current.white - current.black);
    current.mid = Math.min(0.999, Math.max(0.001, fraction));
  }

  const levels = entry.value.levels.map((l, i) => (i === editIndex.value ? current : { ...l }));
  histogramStore.setLevels(props.imageUrl, levels);
};

const onPointerUp = (event) => {
  if (!dragging.value) return;
  dragging.value = null;
  event.currentTarget.releasePointerCapture?.(event.pointerId);
};

// ----------------------------------------------------------------- actions

const onAuto = () => histogramStore.autoStretch(props.imageUrl);
const onLinear = () => histogramStore.linearStretch(props.imageUrl);
const onReset = () => histogramStore.resetStretch(props.imageUrl);
const toggleStats = () => {
  statsOpen.value = !statsOpen.value;
  try {
    localStorage.setItem(STATS_OPEN_KEY, statsOpen.value ? '1' : '0');
  } catch {
    // Storage unavailable: the choice just isn't remembered.
  }
};
const toggleLinked = () => {
  activeChannel.value = 0;
  histogramStore.setLinked(props.imageUrl, !entry.value.linked);
};
</script>
