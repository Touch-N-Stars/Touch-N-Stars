<template>
  <!-- Nur anzeigen, wenn showModal true ist -->
  <div v-if="showModal" class="fixed inset-0 z-50 flex items-center justify-center">
    <!-- Halbtransparenter Overlay-Hintergrund -->
    <div class="absolute inset-0 bg-black/70" @click="closeModal"></div>
    <div v-if="isLoading">
      <!-- Spinner -->
      <div class="flex items-center justify-center w-full h-full">
        <div
          class="w-12 h-12 border-4 border-accent border-t-transparent border-solid rounded-full animate-spin"
        ></div>
      </div>
    </div>
    <!-- Inhalt der Modal -->
    <div v-else class="relative w-full h-full bg-ground z-60 flex items-center justify-center">
      <!-- Zoom Overlay -->
      <div
        class="absolute top-4 left-4 flex items-center gap-2 shadow-lg shadow-black bg-surface-2 text-content text-sm px-3 py-1 rounded-lg z-top pointer-events-none"
      >
        Zoom: {{ zoomLevel.toFixed(2) }}x
        <span
          v-if="isSwitching"
          class="w-3.5 h-3.5 border-2 border-accent border-t-transparent rounded-full animate-spin"
        ></span>
      </div>

      <!-- Control Buttons Container -->
      <div class="absolute top-4 right-4 flex gap-2 z-70">
        <!-- Delete Button (image history only; the parent owns confirmation) -->
        <button
          v-if="imageData && deletable"
          @click="emits('delete')"
          class="w-10 h-10 bg-surface-1/90 hover:bg-status-danger/40 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors backdrop-blur-sm"
          :aria-label="$t('components.sequence.imageHistoryDelete.button')"
          :title="$t('components.sequence.imageHistoryDelete.button')"
          data-testid="image-modal-delete"
        >
          <TrashIcon class="h-6" />
        </button>

        <!-- Histogram Toggle Button (only where raw data exists for the image) -->
        <button
          v-if="imageData && rawSource"
          @click="showHistogram = !showHistogram"
          class="w-10 h-10 rounded-lg shadow-lg flex items-center justify-center transition-colors backdrop-blur-sm"
          :class="
            showHistogram
              ? 'bg-accent-action text-white hover:brightness-110'
              : 'bg-surface-1/90 hover:bg-surface-2 text-content'
          "
          :title="$t('components.helpers.imageModal.histogram')"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="w-6 h-6"
          >
            <!-- Astrophoto histogram: steep rise at start, then smooth decline -->
            <polyline
              points="2,18 3,16 4,12 5,8 6,5 7,4 8,3 10,3 12,4 14,6 16,9 18,12 20,15 22,17"
            />
            <!-- Base line -->
            <line x1="2" y1="20" x2="22" y2="20" />
          </svg>
        </button>

        <!-- Download Button -->
        <button
          v-if="imageData"
          @click="downloadImage"
          class="w-10 h-10 bg-surface-1/90 hover:bg-surface-2 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors backdrop-blur-sm"
        >
          <ArrowDownTrayIcon class="h-6" />
        </button>

        <!-- Close Button -->
        <button
          class="w-10 h-10 bg-surface-1/90 hover:bg-surface-2 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors backdrop-blur-sm"
          @click="closeModal"
          aria-label="Schließen"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke-width="1.5"
            stroke="currentColor"
            class="w-6 h-6"
          >
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <BadButton
        v-if="settingsStore.showSpecial"
        class="absolute top-4 right-40 h-6 z-top"
        :index="index"
      />

      <!-- Browse arrows (image history only). While the next image loads the current one
           stays up, dimmed, so a quick tap sequence does not flicker through spinners. -->
      <button
        v-if="hasPrevious"
        type="button"
        class="absolute left-2 top-1/2 -translate-y-1/2 z-70 w-12 h-12 bg-surface-1/90 hover:bg-surface-2 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors backdrop-blur-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        :aria-label="$t('components.helpers.imageModal.previous')"
        :title="$t('components.helpers.imageModal.previous')"
        data-testid="image-modal-previous"
        @click="emits('previous')"
      >
        <ChevronLeftIcon class="w-7 h-7" />
      </button>
      <button
        v-if="hasNext"
        type="button"
        class="absolute right-2 top-1/2 -translate-y-1/2 z-70 w-12 h-12 bg-surface-1/90 hover:bg-surface-2 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors backdrop-blur-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        :aria-label="$t('components.helpers.imageModal.next')"
        :title="$t('components.helpers.imageModal.next')"
        data-testid="image-modal-next"
        @click="emits('next')"
      >
        <ChevronRightIcon class="w-7 h-7" />
      </button>

      <div class="w-full h-full" @pointerdown.capture="onSwipeStart">
        <!-- The loupe buttons take the row below this view's own buttons -->
        <ZoomableImage
          :imageData="imageData ? displayUrl : null"
          height="100%"
          controlsClass="top-16 right-4"
          :showDownload="false"
          :showFullscreen="false"
          :showCrosshair="false"
          :minZoom="0.5"
          :altText="$t('components.simpleMode.live.lastPicture')"
          :loupeStats="regionStatsPanel"
          class="transition-opacity"
          :class="{ 'opacity-60': isSwitching }"
          @zoom-change="zoomLevel = $event"
          @loupe-change="loupeState = $event"
        >
          <template #placeholder>
            <p class="text-2xl text-white text-center">
              {{ $t('components.helpers.imageModal.no_image') }}
            </p>
          </template>
        </ZoomableImage>
      </div>

      <!-- Histogram Overlay -->
      <div
        v-if="showHistogram && imageData && rawSource"
        class="absolute bottom-4 left-4 right-4 z-70 max-h-[60%] overflow-y-auto"
      >
        <HistogramChart
          :imageUrl="imageData"
          height="100px"
          :extraStats="statistics"
          :regionStats="regionStatsPanel"
          collapsibleStats
          toolbarInChart
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onBeforeUnmount } from 'vue';
import { useBackButton } from '@/composables/useBackButton';
import {
  ArrowDownTrayIcon,
  TrashIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@heroicons/vue/24/outline';
import { downloadImage as downloadImageHelper } from '@/utils/imageDownloader';
import BadButton from './BadButton.vue';
import HistogramChart from '@/components/helpers/HistogramChart.vue';
import ZoomableImage from '@/components/helpers/ZoomableImage.vue';
import { useSettingsStore } from '@/store/settingsStore';
import { useHistogramStore } from '@/store/histogramStore';
import { useRawStretch } from '@/composables/useRawStretch';
import { useRegionStats } from '@/composables/useRegionStats';
import { swipeStep } from '@/utils/swipeGesture';

const settingsStore = useSettingsStore();
const histogramStore = useHistogramStore();

const props = defineProps({
  showModal: {
    type: Boolean,
    default: false,
  },
  imageData: {
    type: String,
    default: null,
  },
  imageDate: {
    type: String,
    default: '0000-00-00',
  },
  isLoading: {
    type: Boolean,
    default: true,
  },
  index: {
    type: Number,
    default: 0,
  },
  statistics: {
    type: Object,
    default: null,
  },
  // Shows a delete button next to download/close; the parent handles the rest.
  deletable: {
    type: Boolean,
    default: false,
  },
  // Raw-data source for histogram and stretch (see histogramStore); null hides the histogram.
  rawSource: {
    type: Object,
    default: null,
  },
  // Browsing: arrows, the arrow keys and a swipe emit previous/next; the parent picks
  // the image and swaps imageData. Off by default, so only the image history browses.
  hasPrevious: {
    type: Boolean,
    default: false,
  },
  hasNext: {
    type: Boolean,
    default: false,
  },
  // The parent is loading the image browsed to; the current one stays up until then.
  isSwitching: {
    type: Boolean,
    default: false,
  },
});

const emits = defineEmits(['close', 'delete', 'previous', 'next']);
const zoomLevel = ref(1);
const showHistogram = ref(false);
const loupeState = ref({ active: false, region: null });

function closeModal() {
  emits('close');
}

async function downloadImage() {
  if (!props.imageData) return;

  await downloadImageHelper(props.imageData, props.imageDate, {
    folderPrefix: 'TNS-Images',
    filePrefix: 'TNS',
  });
}

function browse(step) {
  if (step < 0 && props.hasPrevious) emits('previous');
  else if (step > 0 && props.hasNext) emits('next');
}

function onKeydown(event) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  browse(event.key === 'ArrowLeft' ? -1 : 1);
}

// Swipe to browse, only unzoomed: zoomed in, a drag pans the image, and with the loupe on it
// moves the loupe. Panzoom stops pointerdown from bubbling, hence the capture listener on the
// container; up and cancel are watched on the window so a release outside the image is not lost.
const activePointers = new Set();
let swipeStart = null;

function onSwipeStart(event) {
  if (!props.hasPrevious && !props.hasNext) return;
  activePointers.add(event.pointerId);
  // A second finger makes it a pinch, which never browses.
  swipeStart =
    activePointers.size === 1 && zoomLevel.value <= 1.05 && !loupeState.value.active
      ? { x: event.clientX, y: event.clientY }
      : null;
}

function onSwipeEnd(event) {
  if (!activePointers.delete(event.pointerId)) return;
  if (activePointers.size > 0 || !swipeStart) return;
  const start = swipeStart;
  swipeStart = null;
  if (event.type !== 'pointerup') return;
  browse(swipeStep(event.clientX - start.x, event.clientY - start.y));
}

function bindBrowseListeners(bind) {
  const method = bind ? 'addEventListener' : 'removeEventListener';
  window[method]('keydown', onKeydown);
  window[method]('pointerup', onSwipeEnd);
  window[method]('pointercancel', onSwipeEnd);
  if (!bind) {
    activePointers.clear();
    swipeStart = null;
  }
}

watch(
  () => props.showModal && (props.hasPrevious || props.hasNext),
  (browsing) => bindBrowseListeners(browsing),
  { immediate: true }
);

const { displayUrl } = useRawStretch(
  () => props.imageData,
  () => props.rawSource,
  showHistogram,
  { releaseOnChange: true, releaseOnUnmount: true }
);

// Statistics of the loupe's region, shown next to the loupe and marked on the histogram
const { panel: regionStatsPanel } = useRegionStats(
  () => (props.showModal ? props.imageData : null),
  () => props.rawSource,
  loupeState
);

watch(
  () => props.showModal,
  (newVal) => {
    if (!newVal) {
      zoomLevel.value = 1;
      // Closing drops the stretch and the raw data; reopening starts from the original.
      histogramStore.clearImageCache(props.imageData);
      showHistogram.value = false;
    }
  }
);

// Android: the back button/gesture closes the open image instead of navigating the router
// back to the previous page.
useBackButton(() => props.showModal, closeModal);

onBeforeUnmount(() => {
  bindBrowseListeners(false);
});
</script>

<style scoped>
button[aria-label='Schließen'] {
  z-index: 70;
}
</style>
