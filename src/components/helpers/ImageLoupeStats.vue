<template>
  <Teleport to="body">
    <div
      class="image-loupe-stats z-top"
      :style="boxStyle"
      role="status"
      :aria-label="t('components.helpers.histogram.regionTitle')"
      data-testid="loupe-stats"
    >
      <div class="image-loupe-stats-head">
        <span v-if="error" class="image-loupe-stats-error">
          {{ t('components.helpers.histogram.regionError') }}
        </span>
        <span v-else-if="panel.region" class="image-loupe-stats-region">
          {{
            t('components.helpers.histogram.regionInfo', {
              width: panel.region.w,
              height: panel.region.h,
              x: panel.region.x,
              y: panel.region.y,
            })
          }}
        </span>
        <span v-else class="image-loupe-stats-region">
          {{ t('components.helpers.histogram.regionTitle') }}
        </span>
        <Spinner v-if="panel.status === 'loading'" size="sm" class="image-loupe-stats-spinner" />
      </div>
      <table
        v-if="!error && rows.length"
        :class="{ 'image-loupe-stats-stale': panel.status === 'loading' }"
      >
        <colgroup>
          <col :style="{ width: `${LABEL_WIDTH}px` }" />
          <col v-for="(column, i) in columns" :key="i" :style="{ width: `${column.width}px` }" />
        </colgroup>
        <thead>
          <tr>
            <th></th>
            <th v-for="(column, i) in columns" :key="i">{{ t(column.label) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, c) in rows" :key="c">
            <td class="image-loupe-stats-label" :style="{ color: labelColor(row.label, c) }">
              {{ row.label }}
            </td>
            <td v-for="(column, i) in columns" :key="i">
              <template v-if="column.key === 'max'">
                {{ row.max }}<span class="image-loupe-stats-count">{{ row.maxCountText }}</span>
              </template>
              <template v-else>{{ row[column.key] }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import Spinner from '@/components/helpers/Spinner.vue';
import { regionStatsRows } from '@/utils/rawImage/regionStats';
import {
  LOUPE_STATS_COLUMNS,
  LOUPE_STATS_LABEL_WIDTH as LABEL_WIDTH,
  loupeStatsColumns,
  loupeStatsPlacement,
  loupeStatsSize,
} from '@/utils/loupeLayout';

const { t, locale } = useI18n();

const props = defineProps({
  // From useRegionStats: { status, stats, region }.
  panel: { type: Object, required: true },
  // What the box sits next to, in viewport pixels: the preview window while dragging, the
  // region outline after a resize.
  anchor: { type: Object, required: true },
  // Last touch point, which the box must not cover; null once re-anchored to the outline.
  finger: { type: Object, default: null },
});

const CHANNEL_COLORS = ['#f87171', '#4ade80', '#60a5fa'];
// Set inline from here so the column headers are measured in the font they render in.
const FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const HEADER_FONT = `10px ${FONT_FAMILY}`;

// Rendered width of each column header in the current language; a column grows where its
// translation does not fit (loupeStatsColumns).
let measureContext;
const measureText = (text) => {
  if (measureContext === undefined) {
    measureContext = document.createElement('canvas').getContext('2d') ?? null;
  }
  if (!measureContext) return 0;
  measureContext.font = HEADER_FONT;
  return measureContext.measureText(text).width;
};
const headerWidths = computed(() => {
  void locale.value;
  return Object.fromEntries(
    LOUPE_STATS_COLUMNS.wide.map((column) => [column.key, measureText(t(column.label))])
  );
});

const viewport = ref(readViewport());
function readViewport() {
  return typeof window !== 'undefined'
    ? { width: window.innerWidth, height: window.innerHeight, insets: readSafeArea() }
    : { width: 0, height: 0 };
}
// The page uses viewport-fit=cover, so the notch, the rounded corners and the home indicator
// lie inside innerWidth/innerHeight; the box keeps out of them.
function readSafeArea() {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) ' +
    'env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const insets = {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
  probe.remove();
  return insets;
}
const onResize = () => {
  viewport.value = readViewport();
};
onMounted(() => window.addEventListener('resize', onResize));
onBeforeUnmount(() => window.removeEventListener('resize', onResize));

const error = computed(() => !['idle', 'loading', 'ready'].includes(props.panel.status));
const rows = computed(() => regionStatsRows(props.panel.stats));
const rowCount = computed(() => (error.value ? 0 : rows.value.length));

const placement = computed(() =>
  loupeStatsPlacement(
    props.anchor,
    {
      wide: loupeStatsSize('wide', rowCount.value, headerWidths.value),
      compact: loupeStatsSize('compact', rowCount.value, headerWidths.value),
    },
    viewport.value,
    props.finger
  )
);
const columns = computed(() => loupeStatsColumns(placement.value.variant, headerWidths.value));

const boxStyle = computed(() => {
  const { width, height } = loupeStatsSize(
    placement.value.variant,
    rowCount.value,
    headerWidths.value
  );
  return {
    fontFamily: FONT_FAMILY,
    width: `${width}px`,
    height: `${height}px`,
    transform: `translate(${Math.round(placement.value.left)}px, ${Math.round(placement.value.top)}px)`,
  };
});

const labelColor = (label, c) => (label === 'L' ? '#f4f4f5' : CHANNEL_COLORS[c]);
</script>

<style scoped>
/* Sizes are fixed (loupeStatsSize), so the placement can be computed before rendering. */
.image-loupe-stats {
  position: fixed;
  left: 0;
  top: 0;
  box-sizing: border-box;
  overflow: hidden;
  padding: 4px 6px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.82);
  box-shadow:
    0 0 0 1px rgba(34, 211, 214, 0.6),
    0 6px 18px rgba(0, 0, 0, 0.5);
  color: #e4e4e7;
  font-size: 11px;
  line-height: 14px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
  will-change: transform;
}

.image-loupe-stats-head {
  display: flex;
  height: 14px;
  align-items: center;
  gap: 6px;
  font-size: 10px;
}

.image-loupe-stats-region {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #a1a1aa;
}

.image-loupe-stats-error {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #fbbf24;
}

.image-loupe-stats-spinner {
  width: 10px;
  height: 10px;
  border-width: 1.5px;
  color: rgb(34, 211, 214);
}

table {
  table-layout: fixed;
  width: 100%;
  border-collapse: collapse;
  transition: opacity 150ms;
}

.image-loupe-stats-stale {
  opacity: 0.6;
}

th,
td {
  height: 14px;
  padding: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: right;
}

th {
  font-size: 10px;
  font-weight: normal;
  color: #a1a1aa;
}

.image-loupe-stats-label {
  font-weight: bold;
  text-align: left;
}

.image-loupe-stats-count {
  color: #a1a1aa;
}
</style>
