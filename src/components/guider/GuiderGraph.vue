<template>
  <div>
    <div v-show="isLoading" class="flex items-center justify-center text-accent">
      <Spinner size="lg" />
    </div>
    <div v-show="!isLoading">
      <!-- Own row above the chart, so nothing overlaps on narrow screens -->
      <div class="flex items-center gap-1 px-1">
        <div
          class="flex flex-1 min-w-0 overflow-x-auto scrollbar-hide"
          role="group"
          :aria-label="$t('components.guider.graphSeries.label')"
        >
          <!-- The button is as high as a finger needs, only the chip inside is drawn -->
          <button
            v-for="(entry, index) in series"
            :key="entry.id"
            type="button"
            class="shrink-0 min-h-touch px-0.5 flex items-center rounded-chip focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            :aria-pressed="!hiddenSeries[entry.id]"
            :aria-label="entry.name"
            :title="entry.name"
            @click="toggleSeries(entry.id, index)"
          >
            <span
              class="flex items-center gap-1 h-8 px-1.5 rounded-chip text-xs whitespace-nowrap"
              :class="
                hiddenSeries[entry.id]
                  ? 'text-content-faint line-through'
                  : 'bg-surface-3 text-content'
              "
            >
              <span
                class="shrink-0"
                :class="[entry.mark, { 'opacity-30': hiddenSeries[entry.id] }]"
                :style="{ backgroundColor: entry.color }"
                aria-hidden="true"
              ></span>
              {{ entry.short }}
            </span>
          </button>
        </div>
        <button
          v-if="store.isPINS"
          type="button"
          @click="showSettings = !showSettings"
          :title="$t('components.guider.graphSettings')"
          :aria-label="$t('components.guider.graphSettings')"
          :aria-expanded="showSettings"
          class="shrink-0 min-w-touch min-h-touch flex items-center justify-center hover:text-content"
          :class="showSettings ? 'text-accent' : 'text-content-muted'"
        >
          <Cog6ToothIcon class="w-5 h-5" />
        </button>
        <button
          v-if="collapsible"
          type="button"
          class="shrink-0 min-w-touch min-h-touch flex items-center justify-center text-content hover:text-accent"
          :title="$t('components.guider.hideGraph')"
          :aria-label="$t('components.guider.hideGraph')"
          @click="$emit('collapse')"
        >
          <PanelChevron open class="w-6 h-6" :class="{ 'tns-panel-hint': collapseHint }" />
        </button>
      </div>
      <!-- A phone held sideways has no room for the chart and its settings at once -->
      <div
        class="w-full h-[25vh] min-h-40 relative"
        :class="{ 'short:hidden': store.isPINS && showSettings }"
      >
        <canvas ref="rmsGraph"></canvas>
      </div>
    </div>
    <div
      v-if="store.isPINS"
      v-show="showSettings"
      class="mt-2 p-3 bg-surface-2 rounded-control max-h-[30vh] short:max-h-[40vh] overflow-y-auto"
    >
      <Phd2GraphSettings />
      <button type="button" class="tns-btn-danger mt-3" :disabled="isClearing" @click="clearGraph">
        <TrashIcon class="w-5 h-5" />
        {{ $t('components.guider.clearGraph') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, toRaw, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { sameGuidePlot } from './sameGuidePlot';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import Chart from 'chart.js/auto';
import { useGuiderStore } from '@/store/guiderStore';
import { useI18n } from 'vue-i18n';
import { useToastStore } from '@/store/toastStore';
import { apiStore } from '@/store/store';
import Phd2GraphSettings from './PHD2/pins/Phd2GraphSettings.vue';
import PanelChevron from '@/components/status/PanelChevron.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { Cog6ToothIcon, TrashIcon } from '@heroicons/vue/24/outline';

defineProps({
  // Whether the graph can be closed here and opened again from the status bar
  collapsible: { type: Boolean, default: false },
  // Points out the close button to someone who has not used it yet
  collapseHint: { type: Boolean, default: false },
});
defineEmits(['collapse']);

const { t } = useI18n();
const guiderStore = useGuiderStore();
const toastStore = useToastStore();
const store = apiStore();
const isLoading = computed(() => !Array.isArray(guiderStore.chartInfo?.GuideSteps));
const rmsGraph = ref(null);
const showSettings = ref(false);
const isClearing = ref(false);
let chart = null;

const LINE_MARK = 'w-3 h-0.5 rounded-full';
const BAR_MARK = 'w-2 h-3';
const TRIANGLE_MARK = 'w-2.5 h-2.5 [clip-path:polygon(50%_0,100%_100%,0_100%)]';

// Same order as the datasets in initGraph: the index addresses the dataset.
const series = computed(() => [
  {
    id: 'ra',
    short: 'RA',
    name: t('components.guider.graphSeries.ra'),
    mark: LINE_MARK,
    color: 'rgba(70, 130, 180, 1)',
  },
  {
    id: 'dec',
    short: 'Dec',
    name: t('components.guider.graphSeries.dec'),
    mark: LINE_MARK,
    color: 'rgba(220, 20, 60, 1)',
  },
  {
    id: 'raDuration',
    short: 'RA ms',
    name: t('components.guider.graphSeries.raDuration'),
    mark: BAR_MARK,
    color: 'rgba(70, 130, 180, 0.4)',
  },
  {
    id: 'decDuration',
    short: 'Dec ms',
    name: t('components.guider.graphSeries.decDuration'),
    mark: BAR_MARK,
    color: 'rgba(220, 20, 60, 0.4)',
  },
  {
    id: 'dither',
    short: t('components.guider.native.graph.markers.dither'),
    name: t('components.guider.native.graph.markers.dither'),
    mark: TRIANGLE_MARK,
    color: 'rgba(255, 165, 0, 1)',
  },
]);
const hiddenSeries = reactive({});

function toggleSeries(id, index) {
  hiddenSeries[id] = !hiddenSeries[id];
  if (!chart) return;
  chart.setDatasetVisibility(index, !hiddenSeries[id]);
  chart.update();
}

async function clearGraph() {
  const confirmed = await toastStore.showConfirmation(
    t('components.guider.clearGraph'),
    t('components.guider.clearGraphConfirm'),
    t('components.guider.clearGraph'),
    t('common.cancel')
  );
  if (!confirmed) return;

  isClearing.value = true;
  try {
    await guiderStore.clearGraph();
  } catch {
    toastStore.showToast({
      type: 'error',
      title: t('components.guider.clearGraph'),
      message: t('components.guider.clearGraphError'),
    });
  } finally {
    isClearing.value = false;
  }
}

const initGraph = ({ labels, raDist, decDist, raDur, decDur, dither, maxAbs }) => {
  const ctx = rmsGraph.value.getContext('2d');

  chart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          type: 'line',
          label: 'RA "',
          borderColor: 'rgba(70, 130, 180, 1)',
          backgroundColor: 'rgba(75, 192, 192, 0.2)',
          tension: 0,
          pointRadius: 0,
          data: raDist,
          yAxisID: 'y',
          order: 2,
        },
        {
          type: 'line',
          label: 'Dec "',
          borderColor: 'rgba(220, 20, 60, 1)',
          backgroundColor: 'rgba(153, 102, 255, 0.2)',
          tension: 0,
          pointRadius: 0,
          data: decDist,
          yAxisID: 'y',
          order: 3,
        },
        {
          type: 'bar',
          label: 'RA Duration',
          backgroundColor: 'rgba(70, 130, 180, 0.4)',
          data: raDur,
          yAxisID: 'y1',
          order: 4,
        },
        {
          type: 'bar',
          label: 'Dec Duration',
          backgroundColor: 'rgba(220, 20, 60, 0.4)',
          data: decDur,
          yAxisID: 'y1',
          order: 5,
        },
        {
          type: 'scatter',
          label: 'Dither',
          data: dither,
          yAxisID: 'y',
          showLine: false,
          pointRadius: 6,
          pointStyle: 'triangle',
          backgroundColor: 'rgba(255, 165, 0, 1)',
          order: 1,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: false, // replaced by the buttons above the chart
        },
        tooltip: {
          enabled: false,
        },
      },
      animation: {
        duration: 0,
      },
      scales: {
        x: {
          display: false,
        },
        y: {
          position: 'left',
          min: guiderStore.chartInfo.MinY,
          max: guiderStore.chartInfo.MaxY,
          grid: {
            color: 'rgba(248, 248, 255, 0.1)',
          },
          title: {
            display: true,
            color: '#CCCCCC',
            text: 'RA/Dec',
          },
          ticks: {
            color: '#e5e7eb', // <- Zahlen-Beschriftung auf Y-Achse
          },
        },
        y1: {
          position: 'right',
          stacked: false,
          suggestedMin: -maxAbs,
          suggestedMax: maxAbs,
          grid: {
            drawOnChartArea: false,
          },
          title: {
            display: true,
            color: '#CCCCCC',
            text: 'Duration (ms)',
          },
          ticks: {
            color: '#e5e7eb', // <- Zahlen-Beschriftung auf Y-Achse
          },
        },
      },
    },
  });
};

// Each graph poll replaces chartInfo. Keep the last raw response so comparing
// an unchanged history doesn't create reactive proxies for every guide step.
let lastPlot = null;
watch(
  [rmsGraph, () => guiderStore.showGuiderGraph, isAppBackgrounded, () => guiderStore.chartInfo],
  ([canvas, visible, backgrounded, info]) => {
    if (!canvas || !visible || backgrounded || !Array.isArray(info?.GuideSteps)) return;
    const plot = toRaw(info);
    if (sameGuidePlot(lastPlot, plot)) return;
    lastPlot = plot;
    const { HistorySize: size, GuideSteps: steps } = plot;
    const raDist = Array(size).fill(null);
    const decDist = Array(size).fill(null);
    const raDur = Array(size).fill(null);
    const decDur = Array(size).fill(null);
    const dither = [];
    const labels = Array(size).fill('');

    let maxDuration = 0;

    steps.slice(-size).forEach((step, i) => {
      const ra = step.RADuration ?? 0;
      const dec = step.DECDuration ?? 0;

      raDist[i] = step.RADistanceRawDisplay ?? null;
      decDist[i] = step.DECDistanceRawDisplay ?? null;
      raDur[i] = ra;
      decDur[i] = dec;

      labels[i] = step.Id.toString();

      if (step.Dither && step.Dither !== 'NaN') {
        dither.push({ x: step.Id.toString(), y: 0 });
      }

      maxDuration = Math.max(maxDuration, Math.abs(ra), Math.abs(dec));
    });

    // Dynamische Skalierung der Y1-Achse (symmetrisch)
    const maxAbs = Math.max(maxDuration, 100); // fallback auf 100 falls alles null

    if (!chart) {
      initGraph({ labels, raDist, decDist, raDur, decDur, dither, maxAbs });
      return;
    }

    chart.options.scales.y1.suggestedMin = -maxAbs;
    chart.options.scales.y1.suggestedMax = maxAbs;

    // Y-Achse (RA/Dec) aus Store aktualisieren
    chart.options.scales.y.min = guiderStore.chartInfo.MinY;
    chart.options.scales.y.max = guiderStore.chartInfo.MaxY;

    chart.data.datasets[0].data = raDist;
    chart.data.datasets[1].data = decDist;
    chart.data.datasets[2].data = raDur;
    chart.data.datasets[3].data = decDur;
    chart.data.datasets[4].data = dither;
    chart.data.labels = labels;

    chart.update();
  },
  { flush: 'post' }
);

watch(
  () => guiderStore.phd2StarLost,
  (newValue, oldValue) => {
    if (oldValue === undefined) return; // skip first run

    if (newValue === true && oldValue === false) {
      // Debounce: wait 1.5s before showing toast to avoid false positives when
      // PHD2 briefly emits StarLost immediately before GuidingStopped on a normal stop.
      setTimeout(() => {
        if (guiderStore.phd2StarLost) {
          toastStore.showToast({
            type: 'error',
            title: t('components.guider.phd2.error.title'),
            message: t('components.guider.phd2.error.star-lost-message'),
          });
        }
      }, 1500);
    }
  }
);

// The poller skips the graph fetch while the flyout is closed (the component
// stays mounted via v-show); refresh immediately when it opens so the chart
// does not show stale data until the next poll tick.
watch(
  () => guiderStore.showGuiderGraph,
  (visible) => {
    if (visible) {
      guiderStore.fetchGraphInfos(t);
    }
  }
);

// Restart the graph poller when the backend comes back while this view is
// mounted: a transient connection loss runs clearAllStates(), which stops the
// poller without this view ever unmounting.
watch(
  () => store.isBackendReachable,
  (reachable) => {
    if (reachable && !guiderStore.isFetchingGraph()) {
      guiderStore.fetchGraphInfos(t);
      guiderStore.startFetching(t);
    }
  }
);

onMounted(() => {
  guiderStore.fetchGraphInfos(t);
  guiderStore.startFetching(t);
});

onBeforeUnmount(() => {
  guiderStore.stopFetching();
  if (chart) {
    chart.destroy();
  }
});
</script>

<style scoped></style>
