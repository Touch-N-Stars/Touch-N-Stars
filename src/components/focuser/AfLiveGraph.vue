<template>
  <!-- Chart -->
  <div class="h-[var(--af-chart-height,18rem)] w-full">
    <canvas ref="chartRef"></canvas>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAutofocusStore } from '@/store/autofocusStore';
import { Chart, registerables } from 'chart.js';
import { positionMarker } from '@/utils/chartPositionMarker';

Chart.register(...registerables);

const props = defineProps({
  // Where the focuser stands during the run, drawn as a line
  position: { type: Number, default: null },
});

const L = 'components.focuser.hf.chart';
const { t } = useI18n();
const chartRef = ref(null);
let chartInstance = null;

const autofocusStore = useAutofocusStore();

function updateChart() {
  // Convert autofocus points directly to chart data
  const hfrData = autofocusStore.points
    .filter((point) => point.HFR !== null && point.HFR !== undefined && point.Position !== null)
    .map((point) => ({
      x: point.Position,
      y: point.HFR,
    }))
    .sort((a, b) => a.x - b.x);

  if (!chartInstance) {
    chartInstance = new Chart(chartRef.value, {
      type: 'line',
      plugins: [positionMarker],
      data: {
        datasets: [
          {
            label: t(`${L}.measured`),
            data: hfrData,
            tension: 0.3,
            cubicInterpolationMode: 'default',
            pointRadius: 4,
            pointStyle: 'circle',
            borderColor: 'rgb(34, 211, 238)',
            backgroundColor: 'rgb(34, 211, 238)',
            pointBackgroundColor: 'rgb(34, 211, 238)',
            pointBorderColor: 'rgb(34, 211, 238)',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: {
              color: '#f3f4f6',
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            title: {
              display: true,
              text: t(`${L}.focuserPosition`),
              color: '#f3f4f6',
            },
            ticks: {
              color: '#f3f4f6',
            },
            grid: {
              color: 'rgba(243, 244, 246, 0.2)',
            },
          },
          y: {
            title: {
              display: true,
              text: t(`${L}.hfr`),
              color: '#f3f4f6',
            },
            ticks: {
              color: '#f3f4f6',
            },
            grid: {
              color: 'rgba(243, 244, 246, 0.2)',
            },
          },
        },
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
      },
    });
  } else {
    chartInstance.$position = props.position;
    // Keep the line in the picture when it is past the last point
    chartInstance.options.scales.x.suggestedMin = props.position ?? undefined;
    chartInstance.options.scales.x.suggestedMax = props.position ?? undefined;
    chartInstance.data.datasets[0].data = hfrData;
    chartInstance.update();
  }
}

// Watch autofocus points for real-time updates
watch(
  () => [autofocusStore.points, props.position],
  () => {
    updateChart();
  },
  { deep: true }
);

// Watch for autofocus start to clear chart
watch(
  () => autofocusStore.isRunning,
  (isRunning) => {
    if (isRunning) {
      console.log('[AfLiveGraph] Autofocus started, clearing chart');
      if (chartInstance) {
        chartInstance.data.datasets[0].data = [];
        chartInstance.update();
      }
    }
  }
);

onMounted(() => {
  updateChart();
  console.log('[AfLiveGraph] Livechart mounted');
});

onBeforeUnmount(() => {
  chartInstance?.destroy();
  chartInstance = null;
});
</script>
