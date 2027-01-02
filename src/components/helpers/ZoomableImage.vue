<template>
  <div
    ref="container"
    class="zoomable-image-container relative w-full overflow-hidden"
    :style="{ height: height }"
  >
    <!-- Action Buttons -->
    <!-- Position comes from controlsClass: the right offsets depend on the
         embedding context (full viewport vs. stage window vs. inline pane),
         so hardcoding them here broke every context but one. -->
    <div
      v-if="imageData"
      class="absolute z-30 flex flex-wrap justify-end gap-2"
      :class="controlsClass"
    >
      <!-- Download Button -->
      <button
        v-if="showDownload"
        @click.stop="handleDownload"
        class="w-10 h-10 bg-surface-1/90 hover:bg-surface-2 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors"
        title="Download Image"
      >
        <ArrowDownTrayIcon class="w-5 h-5" />
      </button>

      <!-- Fullscreen Button -->
      <button
        v-if="showFullscreen"
        @click.stop="handleFullscreen"
        class="w-10 h-10 bg-surface-1/90 hover:bg-surface-2 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors"
        title="Open Fullscreen"
      >
        <MagnifyingGlassPlusIcon class="w-5 h-5" />
      </button>

      <!-- Histogram Button -->
      <button
        v-if="showHistogram"
        @click.stop="handleHistogramToggle"
        class="w-10 h-10 rounded-lg shadow-lg flex items-center justify-center transition-colors"
        :class="
          showHistogramActive
            ? 'bg-accent-action text-white hover:brightness-110'
            : 'bg-surface-1/90 hover:bg-surface-2 text-content'
        "
        :title="$t('components.simpleMode.live.histogram')"
        :aria-label="$t('components.simpleMode.live.histogram')"
        :aria-pressed="showHistogramActive"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          class="w-5 h-5"
        >
          <polyline points="2,18 3,16 4,12 5,8 6,5 7,4 8,3 10,3 12,4 14,6 16,9 18,12 20,15 22,17" />
          <line x1="2" y1="20" x2="22" y2="20" />
        </svg>
      </button>

      <!-- Crosshair Button -->
      <ImageCrosshairButton
        v-if="showCrosshair && showCrosshairButton"
        :active="showCrosshairActive"
        :label="$t('components.helpers.zoomableImage.toggleCrosshair')"
        @toggle="handleCrosshairToggle"
      />

      <!-- Loupe Button -->
      <ImageLoupeButton
        v-if="showLoupe"
        :active="isLoupeActive"
        :label="$t('components.helpers.zoomableImage.toggleLoupe')"
        @toggle="handleLoupeToggle"
      />

      <!-- Loupe Zoom Stepper -->
      <button
        v-if="showLoupe && isLoupeActive"
        @click.stop="cycleLoupeZoom"
        class="h-10 min-w-10 px-2 bg-surface-1/90 hover:bg-surface-2 text-content rounded-lg shadow-lg flex items-center justify-center transition-colors text-sm font-semibold tabular-nums"
        :title="$t('components.helpers.zoomableImage.loupeZoom')"
        :aria-label="$t('components.helpers.zoomableImage.loupeZoom')"
      >
        {{ loupeZoomFactor }}×
      </button>

      <!-- Plate Solve Button -->
      <SolvePreparedImage v-if="showSolve" />

      <!-- Extra Buttons Slot -->
      <!-- The slot can offer the actions whose buttons are switched off -->
      <slot
        name="extra-buttons"
        :download="handleDownload"
        :crosshairActive="showCrosshairActive"
        :toggleCrosshair="handleCrosshairToggle"
      />
    </div>

    <!-- Main Image -->
    <div
      v-if="imageData && !imageLoadError"
      class="w-full h-full absolute inset-0 flex items-center justify-center"
      :style="{ transform: 'rotate(' + imageRotation + 'deg)', transformOrigin: 'center' }"
    >
      <img
        ref="image"
        :src="imageData"
        :alt="altText"
        class="w-full h-full object-contain"
        @load="onImageLoad"
        @error="onImageError"
        @click="handleImageClick"
      />
    </div>

    <ImageCrosshairOverlay
      v-if="showCrosshair && showCrosshairActive && crosshairBounds"
      :bounds="crosshairBounds"
      class="z-20"
    />

    <ImageLoupePreview
      v-if="showLoupe && isLoupeActive && loupePreview"
      :image-data="imageData"
      :natural-x="loupePreview.naturalX"
      :natural-y="loupePreview.naturalY"
      :natural-width="loupePreview.naturalWidth"
      :natural-height="loupePreview.naturalHeight"
      :client-x="loupePreview.clientX"
      :client-y="loupePreview.clientY"
      :image-rotation="imageRotation"
      :zoom-factor="loupeZoomFactor"
    />

    <!-- The square the loupe measured, once the preview is gone, so the statistics overlay
         still says where its numbers come from. -->
    <div
      v-if="loupeOutline"
      class="image-loupe-outline absolute z-20 pointer-events-none"
      :style="{
        left: `${loupeOutline.left}px`,
        top: `${loupeOutline.top}px`,
        width: `${loupeOutline.width}px`,
        height: `${loupeOutline.height}px`,
      }"
      aria-hidden="true"
    />

    <ImageLoupeStats
      v-if="showLoupe && isLoupeActive && loupeStats && statsAnchor"
      :panel="loupeStats"
      :anchor="statsAnchor.rect"
      :finger="statsAnchor.finger"
    />

    <!-- Loading Spinner -->
    <div
      v-if="loading && imageData"
      class="absolute inset-0 flex items-center justify-center bg-black/20 z-40 pointer-events-none"
    >
      <div class="flex flex-col items-center text-white">
        <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-white mb-2"></div>
        <p class="text-sm">Loading...</p>
      </div>
    </div>

    <!-- Placeholder -->
    <div
      v-else-if="!imageData || imageLoadError"
      class="flex items-center justify-center w-full h-full bg-surface-2/20"
    >
      <slot name="placeholder">
        <div class="text-content-muted text-center">
          <PhotoIcon class="w-16 h-16 mx-auto mb-2 opacity-50" />
          <p class="text-sm">{{ placeholderText }}</p>
        </div>
      </slot>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, onBeforeUnmount, onMounted, computed, toRef } from 'vue';
import Panzoom from '@panzoom/panzoom';
import { ArrowDownTrayIcon, MagnifyingGlassPlusIcon, PhotoIcon } from '@heroicons/vue/24/outline';
import SolvePreparedImage from '@/components/platesolve/solvePreparedImage.vue';
import ImageCrosshairButton from '@/components/helpers/ImageCrosshairButton.vue';
import ImageCrosshairOverlay from '@/components/helpers/ImageCrosshairOverlay.vue';
import ImageLoupeButton from '@/components/helpers/ImageLoupeButton.vue';
import ImageLoupePreview from '@/components/helpers/ImageLoupePreview.vue';
import ImageLoupeStats from '@/components/helpers/ImageLoupeStats.vue';
import { useImageCrosshair } from '@/composables/useImageCrosshair';
import { useImageLoupe } from '@/composables/useImageLoupe';
import { useSettingsStore } from '@/store/settingsStore';
import { calculateContainedImageBounds } from '@/utils/imageGeometry';
import { loupePreviewRect, loupeRegionOutline } from '@/utils/loupeLayout';

const props = defineProps({
  imageData: {
    type: String,
    default: null,
  },
  // Positioning of the control cluster, relative to this component's box.
  controlsClass: {
    type: [String, Array],
    default: 'top-2 right-2',
  },
  altText: {
    type: String,
    default: 'Zoomable Image',
  },
  placeholderText: {
    type: String,
    default: 'No image available',
  },
  loading: {
    type: Boolean,
    default: false,
  },
  showDownload: {
    type: Boolean,
    default: true,
  },
  showFullscreen: {
    type: Boolean,
    default: true,
  },
  showHistogram: {
    type: Boolean,
    default: false,
  },
  showCrosshair: {
    type: Boolean,
    default: true,
  },
  // False keeps the crosshair itself and leaves its switch to the extra-buttons slot
  showCrosshairButton: {
    type: Boolean,
    default: true,
  },
  showLoupe: {
    type: Boolean,
    default: true,
  },
  showSolve: {
    type: Boolean,
    default: false,
  },
  minZoom: {
    type: Number,
    default: 0.8,
  },
  maxZoom: {
    type: Number,
    default: 40,
  },
  height: {
    type: String,
    default: '60vh',
  },
  // Statistics of the loupe's region from useRegionStats ({ status, stats, region }), shown
  // next to the loupe; null hides them.
  loupeStats: {
    type: Object,
    default: null,
  },
});

const emits = defineEmits([
  'download',
  'fullscreen',
  'histogram-toggle',
  'zoom-change',
  'image-load',
  'image-error',
  'click',
  // { active, region }: region is the loupe's last position (natural pixels of the shown
  // image plus zoomFactor) or null; feeds the region statistics (useRegionStats).
  'loupe-change',
]);

const settingsStore = useSettingsStore();
const imageRotation = computed(() => settingsStore.currentImageRotation);

// Refs
const container = ref(null);
const image = ref(null);
let panzoomInstance = null;

// Double-tap detection
let lastTapTime = 0;
const DOUBLE_TAP_DELAY = 300;

// State
const zoomLevel = ref(1);
const imageLoadError = ref(false);
const showHistogramActive = ref(false);

// Store zoom and pan state
const savedZoom = ref(null);
const savedPan = ref(null);
const {
  isCrosshairVisible: showCrosshairActive,
  crosshairBounds,
  clearCrosshairBounds,
  scheduleCrosshairUpdate,
  toggleCrosshair,
} = useImageCrosshair({
  containerRef: container,
  imageRef: image,
  imageRotationRef: imageRotation,
  imageDataRef: toRef(props, 'imageData'),
});

const {
  isLoupeActive: isLoupeToggled,
  loupePreview,
  loupeRegion,
  loupeZoomFactor,
  toggleLoupe,
  cycleLoupeZoom,
  attachLoupePointerHandlers,
  detachLoupePointerHandlers,
} = useImageLoupe({
  containerRef: container,
  imageRef: image,
  imageRotationRef: imageRotation,
});
// The loupe state is stored app-wide; an image without the loupe button must ignore it, or a
// loupe left on elsewhere (camera page) disables zoom here with no way to switch it off.
const isLoupeActive = computed(() => props.showLoupe && isLoupeToggled.value);

watch(
  [isLoupeActive, loupeRegion, loupeZoomFactor],
  ([active, region, zoomFactor]) => {
    emits('loupe-change', {
      active,
      region: active && region ? { ...region, zoomFactor } : null,
    });
  },
  { immediate: true }
);

// Where the statistics overlay sits: next to the preview window while dragging; after release
// it stays where it was, so it does not jump. On a resize the image moves, so it then moves
// next to the region outline.
const statsAnchor = ref(null);
const loupeImageBounds = ref(null);
const viewportSize = () => ({ width: window.innerWidth, height: window.innerHeight });

const updateLoupeImageBounds = () => {
  loupeImageBounds.value = calculateContainedImageBounds(
    image.value,
    container.value,
    imageRotation.value
  );
};

const loupeOutlineBox = computed(() =>
  isLoupeActive.value && loupeRegion.value
    ? loupeRegionOutline(
        { ...loupeRegion.value, zoomFactor: loupeZoomFactor.value },
        loupeImageBounds.value,
        imageRotation.value
      )
    : null
);
// Shown only with statistics on screen and while no preview covers the finger.
const loupeOutline = computed(() =>
  props.loupeStats && !loupePreview.value ? loupeOutlineBox.value : null
);

// On release the anchor keeps the last touch point, so the box stays exactly where it was.
watch(loupePreview, (preview) => {
  if (!preview) return;
  updateLoupeImageBounds();
  statsAnchor.value = {
    rect: loupePreviewRect(preview, viewportSize()),
    finger: { x: preview.clientX, y: preview.clientY },
  };
});

watch(isLoupeActive, (active) => {
  if (!active) statsAnchor.value = null;
});

const onLoupeResize = () => {
  if (!isLoupeActive.value || !loupeRegion.value) return;
  updateLoupeImageBounds();
  if (loupePreview.value || !loupeOutlineBox.value || !container.value) return;
  const origin = container.value.getBoundingClientRect();
  const box = loupeOutlineBox.value;
  statsAnchor.value = {
    rect: { ...box, left: origin.left + box.left, top: origin.top + box.top },
    finger: null,
  };
};

// The image area also changes size without a window resize, e.g. when a docked panel opens.
let loupeResizeObserver = null;
onMounted(() => {
  window.addEventListener('resize', onLoupeResize);
  if (typeof ResizeObserver !== 'undefined' && container.value) {
    loupeResizeObserver = new ResizeObserver(() => onLoupeResize());
    loupeResizeObserver.observe(container.value);
  }
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', onLoupeResize);
  loupeResizeObserver?.disconnect();
});
watch(imageRotation, () => nextTick(onLoupeResize));

// Initialize Panzoom when image loads
const onImageLoad = () => {
  imageLoadError.value = false;
  nextTick(() => {
    if (isLoupeActive.value) {
      if (image.value) attachLoupePointerHandlers(image.value);
      updateLoupeImageBounds();
    } else {
      initPanzoom();
    }
    emits('image-load');
  });
};

const onImageError = (event) => {
  imageLoadError.value = true;
  clearCrosshairBounds();
  emits('image-error', event);
};

const handlePanzoomChange = () => {
  if (!panzoomInstance) return;

  zoomLevel.value = panzoomInstance.getScale();
  scheduleCrosshairUpdate();
  emits('zoom-change', zoomLevel.value);
};

const handleWheel = (event) => {
  if (!panzoomInstance) return;
  panzoomInstance.zoomWithWheel(event);
};

const initPanzoom = () => {
  // Save current zoom and pan state before destroying
  if (panzoomInstance) {
    savedZoom.value = panzoomInstance.getScale();
    savedPan.value = panzoomInstance.getPan();
    destroyPanzoom();
  }

  if (!image.value || !container.value) return;

  try {
    // Create new Panzoom instance on the image element directly
    panzoomInstance = Panzoom(image.value, {
      maxScale: props.maxZoom,
      minScale: props.minZoom,
      contain: 'outside',
      step: 1.5, // Zoom increment per mousewheel/pinch event
      friction: 0.15, // Drag deceleration (lower = slower/more resistance)
      startScale: savedZoom.value || 1,
      startX: savedPan.value?.x || 0,
      startY: savedPan.value?.y || 0,
    });

    // Listen to zoom changes
    image.value.addEventListener('panzoomchange', handlePanzoomChange);

    // Add mousewheel support
    container.value.addEventListener('wheel', handleWheel);

    // Add double-tap support
    image.value.addEventListener('touchstart', handleTouchStart, { passive: false });
    scheduleCrosshairUpdate();
  } catch (error) {
    console.error('Error initializing Panzoom:', error);
  }
};

const destroyPanzoom = () => {
  if (image.value) {
    image.value.removeEventListener('panzoomchange', handlePanzoomChange);
    image.value.removeEventListener('touchstart', handleTouchStart);
  }
  if (container.value) {
    container.value.removeEventListener('wheel', handleWheel);
  }
  if (panzoomInstance) {
    try {
      panzoomInstance.destroy();
    } catch (error) {
      console.warn('Error destroying Panzoom:', error);
    }
    panzoomInstance = null;
  }
};

const handleDownload = () => {
  emits('download', { imageData: props.imageData, zoomLevel: zoomLevel.value });
};

const handleFullscreen = () => {
  emits('fullscreen', { imageData: props.imageData, zoomLevel: zoomLevel.value });
};

const handleHistogramToggle = () => {
  showHistogramActive.value = !showHistogramActive.value;
  emits('histogram-toggle');
};

const handleCrosshairToggle = () => {
  toggleCrosshair();
};

const handleLoupeToggle = () => {
  toggleLoupe();
};

const handleImageClick = () => {
  if (isLoupeActive.value) return;
  emits('click', { imageData: props.imageData, zoomLevel: zoomLevel.value });
};

const doubleTapZoom = (touch) => {
  if (!panzoomInstance || !image.value || !container.value) return;
  const currentScale = panzoomInstance.getScale();

  if (Math.abs(currentScale - 1) < 0.1) {
    // At fit view → zoom to 1:1 pixels centered on tap point
    const containerRect = container.value.getBoundingClientRect();
    const fitScale = Math.min(
      containerRect.width / image.value.naturalWidth,
      containerRect.height / image.value.naturalHeight
    );
    const targetScale = 1 / fitScale;
    panzoomInstance.zoomToPoint(targetScale, { clientX: touch.clientX, clientY: touch.clientY });
  } else {
    // Not at fit view → reset to fit
    panzoomInstance.reset();
  }
};

const handleTouchStart = (event) => {
  if (isLoupeActive.value) return;
  if (event.touches.length !== 1) return;
  const now = Date.now();
  const diff = now - lastTapTime;
  if (diff < DOUBLE_TAP_DELAY && diff > 0) {
    event.preventDefault();
    event.stopPropagation();
    doubleTapZoom(event.touches[0]);
    lastTapTime = 0;
  } else {
    lastTapTime = now;
  }
};

// Watch for image changes
watch(
  () => props.imageData,
  (newVal, oldVal) => {
    if (!newVal && oldVal) {
      destroyPanzoom();
      detachLoupePointerHandlers();
      clearCrosshairBounds();
      zoomLevel.value = 1;
    }
  }
);

// Pause Panzoom while the loupe is active so single-finger gestures drive the loupe preview.
watch(isLoupeActive, (active) => {
  if (active) {
    if (panzoomInstance) {
      savedZoom.value = panzoomInstance.getScale();
      savedPan.value = panzoomInstance.getPan();
      destroyPanzoom();
    }
    if (image.value) attachLoupePointerHandlers(image.value);
  } else {
    detachLoupePointerHandlers();
    if (image.value && props.imageData && !imageLoadError.value) {
      initPanzoom();
    }
  }
});

// Cleanup on unmount
onBeforeUnmount(() => {
  destroyPanzoom();
  detachLoupePointerHandlers();
});
</script>

<style scoped>
.image-loupe-outline {
  box-sizing: border-box;
  border: 1px solid rgba(34, 211, 214, 0.9);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
}

.zoomable-image-container {
  position: relative;
  background-color: transparent;
}

.zoomable-image-container img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  pointer-events: auto;
}
</style>
