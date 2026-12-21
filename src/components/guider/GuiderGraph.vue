<template>
  <!-- Only the chart, as large as its parent makes it. The canvas is out of flow, otherwise it
       keeps the box from getting smaller again. -->
  <div class="relative w-full">
    <div v-show="isLoading" class="absolute inset-0 grid place-items-center text-accent">
      <Spinner size="lg" />
    </div>
    <div v-show="!isLoading" class="absolute inset-0">
      <canvas ref="rmsGraph"></canvas>
    </div>
  </div>
</template>

<script setup>
import { computed, toRaw, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { sameGuidePlot } from './sameGuidePlot';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import Chart from 'chart.js/auto';
import { useGuiderStore } from '@/store/guiderStore';
import { useI18n } from 'vue-i18n';
import { useToastStore } from '@/store/toastStore';
import { apiStore } from '@/store/store';
import Spinner from '@/components/helpers/Spinner.vue';
import { GUIDE_GRAPH_SERIES } from './guideGraphSeries';

const { t } = useI18n();
const guiderStore = useGuiderStore();
const toastStore = useToastStore();
const store = apiStore();
const isLoading = computed(() => !Array.isArray(guiderStore.chartInfo?.GuideSteps));
const rmsGraph = ref(null);
let chart = null;

// Below this width the axes go without their titles, which would take the room of the lines.
const AXIS_TITLE_MIN_WIDTH = 420;

const isVisible = ({ id }) => !guiderStore.hiddenGraphSeries.includes(id);

const initGraph = ({ labels, raDist, decDist, raDur, decDur, dither, maxAbs }) => {
  const ctx = rmsGraph.value.getContext('2d');

  chart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      // In the order of GUIDE_GRAPH_SERIES. `order` is the drawing order, 1 on top.
      datasets: [
        {
          type: 'line',
          tension: 0,
          pointRadius: 0,
          data: raDist,
          yAxisID: 'y',
          order: 2,
        },
        {
          type: 'line',
          tension: 0,
          pointRadius: 0,
          data: decDist,
          yAxisID: 'y',
          order: 3,
        },
        {
          type: 'bar',
          data: raDur,
          yAxisID: 'y1',
          order: 4,
        },
        {
          type: 'bar',
          data: decDur,
          yAxisID: 'y1',
          order: 5,
        },
        {
          type: 'scatter',
          data: dither,
          yAxisID: 'y',
          showLine: false,
          pointRadius: 6,
          pointStyle: 'triangle',
          order: 1,
        },
      ].map((dataset, index) => {
        const { id, color } = GUIDE_GRAPH_SERIES[index];
        return { ...dataset, label: id, borderColor: color, backgroundColor: color };
      }),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        // GuideGraphLegend.vue instead
        legend: {
          display: false,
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
            display: showAxisTitle,
            color: '#CCCCCC',
            text: 'RA/Dec',
          },
          ticks: {
            display: ({ chart }) => chart.height >= 56,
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
            display: showAxisTitle,
            color: '#CCCCCC',
            text: 'Duration (ms)',
          },
          ticks: {
            display: ({ chart }) => chart.height >= 56,
            color: '#e5e7eb', // <- Zahlen-Beschriftung auf Y-Achse
          },
        },
      },
    },
  });
  applyVisibility();
};

const showAxisTitle = ({ chart }) => chart.width >= AXIS_TITLE_MIN_WIDTH && chart.height >= 100;

function applyVisibility() {
  if (!chart) return;
  GUIDE_GRAPH_SERIES.forEach((series, index) => {
    chart.setDatasetVisibility(index, isVisible(series));
  });
  chart.update();
}
watch(() => guiderStore.hiddenGraphSeries, applyVisibility);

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

// The poller skips the graph fetch while the graph is folded away (the component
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
