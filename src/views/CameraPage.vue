<template>
  <div class="camera-page">
    <div class="text-center">
      <!-- Camera Connection Status -->
      <div class="w-full flex justify-center mb-3">
        <div class="max-w-xl">
          <DeviceNotConnected
            v-if="!store.cameraInfo.Connected"
            messageKey="components.camera.connect"
            device="camera"
          />
        </div>
      </div>

      <!-- Hauptbereich, wenn Kamera verbunden -->
      <!-- Image area fills exactly the stage window (same rect as App.vue's
           frame mask) with its own rounded clipping, so the photo stays inside
           the frame instead of painting over rails and corners. -->
      <div
        v-show="store.cameraInfo.Connected"
        class="fixed z-10 flex rounded-[var(--stage-radius)] overflow-hidden bg-ground"
        :class="isLandscape ? 'flex-row' : 'flex-col'"
        :style="stageWindowStyle"
      >
        <!-- Sideways there is no height for the direction pad below the picture -->
        <CaptureDevicePanel v-if="isLandscape && openDevice === 'mount'" device="mount" aside />

        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
          <!-- Image pane: takes whatever space the panels below leave free -->
          <div ref="imagePane" class="relative flex-1 min-w-0 min-h-0">
            <ZoomableImage
              :imageData="stretchedImageUrl"
              :showDownload="false"
              :showCrosshairButton="false"
              :showFullscreen="false"
              :showHistogram="true"
              :showSolve="true"
              :loading="imageStore.isImageFetching || stretchRendering"
              height="100%"
              :controlsClass="[
                'top-2 right-2 left-21 *:min-w-touch *:min-h-touch',
                noRoomForTools ? 'hidden!' : '',
              ]"
              altText="Captured Astrophoto"
              placeholderText="No image captured yet"
              @download="handleDownload"
              @histogram-toggle="showHistogram = !showHistogram"
              @loupe-change="loupeState = $event"
              :loupeStats="regionStatsPanel"
              class="bg-surface-1"
            >
              <!-- Custom placeholder -->
              <template #placeholder>
                <div class="flex flex-col items-center justify-center text-content-muted">
                  <img
                    src="../assets/Logo_TouchNStars_600x600.png"
                    alt="TouchNStars Logo"
                    class="w-44 h-44 opacity-50 mb-4"
                  />
                  <p class="text-lg">One touch to the stars</p>
                </div>
              </template>

              <template #extra-buttons="{ download, crosshairActive, toggleCrosshair }">
                <ImageToolsMenu
                  :crosshairActive="crosshairActive"
                  :statsActive="showCaptureStats"
                  :canCenter="Boolean(cameraStore.plateSolveResult?.Coordinates)"
                  @download="download"
                  @toggle-crosshair="toggleCrosshair"
                  @toggle-stats="toggleCaptureStats"
                  @center="openSlewModal"
                />
              </template>
            </ZoomableImage>

            <DeviceButtons
              v-model:active="active"
              :devices="shownDevices"
              class="absolute left-1.5 top-2 z-30"
            />

            <!-- PINS: Capture Stats Overlay -->
            <div
              v-if="
                store.isPINS && showCaptureStats && store.lastImageStats && imageStore.imageData
              "
              class="absolute left-0 top-0 right-0 z-20 flex flex-col p-2 text-xs text-content bg-black/50"
            >
              <div v-if="statsLoading" class="flex items-center gap-2 py-1 opacity-60">
                <svg
                  class="w-3 h-3 animate-spin text-accent"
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
                <span class="text-accent text-xs">updating…</span>
              </div>
              <div class="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-14 pl-19">
                <div v-if="store.lastImageStats.Stars !== undefined" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.helpers.histogram.stars') }}:</span
                  >
                  <span class="truncate">{{ store.lastImageStats.Stars }}</span>
                </div>
                <div v-if="isValidStat(store.lastImageStats.HFR)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.hfr') }}:</span
                  >
                  <span class="truncate">{{ store.lastImageStats.HFR.toFixed(2) }}</span>
                </div>
                <div v-if="isValidStat(store.lastImageStats.HFRStDev)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.HFRStDev') }}:</span
                  >
                  <span class="truncate">{{ store.lastImageStats.HFRStDev.toFixed(2) }}</span>
                </div>
                <div v-if="isValidStat(store.lastImageStats.Mean)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.mean') }}:</span
                  >
                  <span class="truncate">{{ store.lastImageStats.Mean.toFixed(1) }}</span>
                </div>
                <div v-if="isValidStat(store.lastImageStats.Median)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.median') }}:</span
                  >
                  <span class="truncate">{{ store.lastImageStats.Median.toFixed(0) }}</span>
                </div>
                <div
                  v-if="isValidStat(store.lastImageStats.MedianAbsoluteDeviation)"
                  class="flex gap-1 min-w-0"
                >
                  <span class="font-bold whitespace-nowrap">MAD:</span>
                  <span class="truncate">{{
                    store.lastImageStats.MedianAbsoluteDeviation.toFixed(1)
                  }}</span>
                </div>
                <div v-if="isValidStat(store.lastImageStats.StDev)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.stDev') }}:</span
                  >
                  <span class="truncate">{{ store.lastImageStats.StDev.toFixed(1) }}</span>
                </div>
                <div v-if="isValidStat(store.lastImageStats.Min)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.Min') }}:</span
                  >
                  <span class="truncate"
                    >{{ store.lastImageStats.Min.toFixed(0)
                    }}<span
                      v-if="isValidStat(store.lastImageStats.MinOccurrences)"
                      class="text-content-muted"
                      >({{ store.lastImageStats.MinOccurrences }}x)</span
                    ></span
                  >
                </div>
                <div v-if="isValidStat(store.lastImageStats.Max)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.Max') }}:</span
                  >
                  <span class="truncate"
                    >{{ store.lastImageStats.Max.toFixed(0)
                    }}<span
                      v-if="isValidStat(store.lastImageStats.MaxOccurrences)"
                      class="text-content-muted"
                      >({{ store.lastImageStats.MaxOccurrences }}x)</span
                    ></span
                  >
                </div>
                <div v-if="isValidStat(store.lastImageStats.Gain)" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.items.takeExposure.gain') }}:</span
                  >
                  <span class="truncate">{{ store.lastImageStats.Gain }}</span>
                </div>
                <div v-if="effectiveOffset !== null" class="flex gap-1 min-w-0">
                  <span class="font-bold whitespace-nowrap"
                    >{{ $t('components.sequence.items.takeExposure.offset') }}:</span
                  >
                  <span class="truncate">{{ effectiveOffset }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Histogram: docked below the image so it never covers the picture
             being stretched. -->
          <div
            v-if="showHistogram && imageStore.imageData && !(panelBelow && isShort)"
            class="relative shrink-0 overflow-y-auto scrollbar-thin border-line"
            :class="histogramClasses"
          >
            <div
              v-if="statsLoading && store.isPINS && showHistogram"
              class="absolute inset-0 z-10 flex items-center justify-center bg-black/40"
            >
              <svg
                class="w-5 h-5 animate-spin text-accent"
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
            </div>
            <HistogramChart
              :imageUrl="imageStore.imageData"
              :height="isLandscape || isShort ? '96px' : '170px'"
              collapsibleStats
              toolbarInChart
              class="rounded-none! border-0!"
              :regionStats="regionStatsPanel"
              :extraStats="isSaveEnabled || store.isPINS ? captureStats : null"
              :saveEnabled="isSaveEnabled || store.isPINS"
              @toggle-save="onToggleSave"
            />
          </div>

          <CaptureDevicePanel v-if="panelBelow && openDevice" :device="openDevice" />
          <CaptureSettingPanel
            v-else-if="active && !openDevice"
            :capture="capture"
            :setting="active"
          />
        </div>

        <CaptureControls v-model:active="active" :capture="capture" />
      </div>

      <!-- Slew Modal -->
      <div
        v-if="cameraStore.slewModal"
        ref="slewOverlay"
        class="fixed inset-0 z-modal-raised flex items-center justify-center bg-black/50"
      >
        <div
          role="dialog"
          aria-modal="true"
          :aria-label="$t('components.sequence.simple.approachMode.center')"
          class="bg-surface-1 rounded-card p-4 overflow-y-auto max-h-[95vh] border border-line scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-gray-800/50"
        >
          <CenterHere :readForCapture="capture.readForCapture" />
          <button
            @click="cameraStore.slewModal = false"
            :aria-label="$t('common.close')"
            class="fixed top-2 right-2 min-h-touch min-w-touch flex items-center justify-center text-content-muted hover:text-content bg-surface-1 rounded-full"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useModalEscape } from '@/composables/useModalEscape';
import { useElementSize, useWindowSize } from '@vueuse/core';
import { useOrientation } from '@/composables/useOrientation';
import { useStageWindow } from '@/composables/useStageWindow';
import { apiStore } from '@/store/store';
import { useCameraStore } from '@/store/cameraStore';
import { useImagetStore } from '@/store/imageStore';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import ZoomableImage from '@/components/helpers/ZoomableImage.vue';
import HistogramChart from '@/components/helpers/HistogramChart.vue';
import CenterHere from '@/components/camera/CenterHere.vue';
import ImageToolsMenu from '@/components/camera/ImageToolsMenu.vue';
import CaptureControls from '@/components/camera/CaptureControls.vue';
import CaptureSettingPanel from '@/components/camera/CaptureSettingPanel.vue';
import CaptureDevicePanel from '@/components/camera/CaptureDevicePanel.vue';
import DeviceButtons from '@/components/camera/DeviceButtons.vue';
import FocusIcon from '@/components/icons/FocusIcon.vue';
import MountIcon from '@/components/icons/MountIcon.vue';
import { useCaptureSettings } from '@/composables/useCaptureSettings';
import { downloadImage as downloadImageHelper } from '@/utils/imageDownloader';
import apiService from '@/services/apiService';

// Stores
import { useRawStretch } from '@/composables/useRawStretch';
import { useRegionStats } from '@/composables/useRegionStats';

const store = apiStore();
const cameraStore = useCameraStore();
const slewOverlay = ref(null);
useModalEscape(slewOverlay, () => {
  cameraStore.slewModal = false;
});
const imageStore = useImagetStore();

const isSaveEnabled = computed(() => store.profileInfo?.SnapShotControlSettings?.Save !== false);

// State
const showHistogram = ref(false);
// imageStore releases the entry whenever it replaces imageData.
const { displayUrl: stretchedImageUrl, rendering: stretchRendering } = useRawStretch(
  () => imageStore.imageData,
  () => ({ kind: 'prepared' }),
  showHistogram
);
// Statistics of the loupe's region, shown next to the loupe (and marked on the histogram).
const loupeState = ref({ active: false, region: null });
const { panel: regionStatsPanel } = useRegionStats(
  () => imageStore.imageData,
  () => ({ kind: 'prepared' }),
  loupeState
);
const showCaptureStats = ref(false);
const statsLoading = ref(false);

const captureStats = computed(() => {
  if (store.isPINS && store.lastImageStats) {
    return store.lastImageStats;
  }
  const arr = store.imageHistoryInfo;
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const last = arr[arr.length - 1];
  return last?.ImageType === 'SNAPSHOT' ? last : null;
});

function isValidStat(v) {
  return typeof v === 'number' && !isNaN(v);
}

const effectiveOffset = computed(() => {
  const raw = store.lastImageStats?.Offset;
  if (raw === -1 || !isValidStat(raw)) {
    const profileOffset = store.profileInfo?.CameraSettings?.Offset;
    return isValidStat(profileOffset) ? profileOffset : null;
  }
  return raw;
});

// Check if in landscape mode
const { isLandscape } = useOrientation();

// Stage window rect, shared with App.vue's frame mask
const { stageWindowStyle } = useStageWindow();

// Docked histogram panel: always below the image. Portrait has the height to show
// it in full (stats included); the cap only guards against tiny screens.
const histogramClasses = computed(() =>
  isLandscape.value ? 'max-h-[45%] border-t' : 'max-h-[60%] border-t'
);

// What the next picture is taken with
const capture = useCaptureSettings();
// What can be moved by hand while watching the picture
const devices = computed(() => [
  ...(store.mountInfo.Connected
    ? [{ id: 'mount', icon: MountIcon, labelKey: 'components.mount.title' }]
    : []),
  ...(store.focuserInfo.Connected
    ? [{ id: 'focuser', icon: FocusIcon, labelKey: 'components.focuser.focus' }]
    : []),
]);
// The one open panel: a value of the capture bar or a device, '' for none
const active = ref('');
const openDevice = computed(() => devices.value.find(({ id }) => id === active.value)?.id ?? '');
watch(devices, () => {
  if (['mount', 'focuser'].includes(active.value) && !openDevice.value) active.value = '';
});
const panelBelow = computed(
  () => active.value && !(isLandscape.value && openDevice.value === 'mount')
);
// Where panel and histogram do not both fit, the panel takes its place while it is open
const { width: windowWidth, height: windowHeight } = useWindowSize();
const isShort = computed(() => windowHeight.value < 760);
// Two buttons need 136px; on a lower picture only that of the open panel stays, to close it
const imagePane = ref(null);
const { height: imagePaneHeight } = useElementSize(imagePane);
const shownDevices = computed(() =>
  imagePaneHeight.value < 136
    ? devices.value.filter(({ id }) => id === openDevice.value)
    : devices.value
);
// On the smallest phones held sideways the direction pad leaves the picture too narrow for them
const noRoomForTools = computed(
  () => isLandscape.value && openDevice.value === 'mount' && windowWidth.value < 700
);

// Image overlay actions
const toggleCaptureStats = () => {
  showCaptureStats.value = !showCaptureStats.value;
};

const openSlewModal = () => {
  cameraStore.slewModal = true;
};

// Event handlers
const handleDownload = async (data) => {
  await downloadImageHelper(data.imageData, new Date().toISOString().split('T')[0], {
    folderPrefix: 'TNS-Images',
    filePrefix: 'TNS',
  });
};

const onToggleSave = async () => {
  await apiService.profileChangeValue('SnapShotControlSettings-Save', true);
};

let statsLoadingTimeout = null;
const setStatsLoading = (value) => {
  statsLoading.value = value;
  if (statsLoadingTimeout) {
    clearTimeout(statsLoadingTimeout);
    statsLoadingTimeout = null;
  }
  if (value) {
    // Safety net: drop the spinner after 5 s even if no fresh stats arrive
    // (e.g. on app resume where imageData was refetched without a new capture).
    statsLoadingTimeout = setTimeout(() => {
      statsLoading.value = false;
      statsLoadingTimeout = null;
    }, 5000);
  }
};

watch(
  () => imageStore.imageData,
  (newVal, oldVal) => {
    if (newVal && oldVal && newVal !== oldVal && store.isPINS && showHistogram.value) {
      setStatsLoading(true);
    }
  }
);

watch(
  () => store.lastImageStats,
  (newVal, oldVal) => {
    const hasChanged = newVal?.Timestamp !== oldVal?.Timestamp;
    if (!hasChanged) return;
    setStatsLoading(false);
  }
);

// Load image on mount if imageData is empty
onMounted(async () => {
  console.log('[CameraPage] mounted, imageData =', !!imageStore.imageData);
  if (!imageStore.imageData) {
    await imageStore.getImage();
  }
  await cameraStore.readSettings();
});
</script>
