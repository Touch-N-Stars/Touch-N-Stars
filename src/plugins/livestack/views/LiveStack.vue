<template>
  <div class="livestack-page">
    <div v-if="versionTooOld" class="tns-card m-4 text-center text-status-danger">
      {{ t('plugins.livestack.errors.api_version_required', { version: MINIMUM_API_VERSION }) }}
    </div>

    <!-- Fills exactly the stage window with its own rounded clipping, so a zoomed image stays
         inside the frame (same as CameraPage). -->
    <div
      v-else
      class="fixed z-10 flex rounded-[var(--stage-radius)] overflow-hidden bg-ground"
      :class="isLandscape ? 'flex-row' : 'flex-col'"
      :style="stageWindowStyle"
    >
      <LivestackHeader
        v-if="!isLandscape && hasStacks"
        class="shrink-0 border-b border-line px-3 py-1"
      />

      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        <div class="relative min-h-0 min-w-0 flex-1">
          <ZoomableImage
            :imageData="stretchedImageUrl"
            :loading="isLoading || stretchRendering"
            :showDownload="true"
            :showFullscreen="false"
            :showHistogram="true"
            controlsClass="right-2 top-2 *:min-w-touch *:min-h-touch"
            height="100%"
            :altText="imageAltText"
            @image-error="pictureFailed"
            @download="handleDownload"
            @histogram-toggle="showHistogram = !showHistogram"
            @loupe-change="loupeState = $event"
            :loupeStats="regionStatsPanel"
            class="bg-surface-1"
          >
            <template #placeholder>
              <Spinner v-if="!ready || isLoading" size="lg" class="text-accent" />
              <div
                v-else-if="!hasStacks"
                class="flex max-w-sm flex-col items-center gap-2 px-6 text-center text-content-muted"
                data-testid="livestack-empty"
              >
                <img
                  src="../../../assets/Logo_TouchNStars_600x600.png"
                  alt=""
                  class="h-32 w-32 opacity-50 short:h-20 short:w-20"
                />
                <p class="text-lg text-content">{{ emptyState.title }}</p>
                <p class="text-sm">{{ emptyState.text }}</p>
                <button
                  v-if="emptyState.action"
                  type="button"
                  class="tns-btn-secondary mt-1 w-auto!"
                  @click="emptyState.action.run"
                >
                  {{ emptyState.action.label }}
                </button>
              </div>
            </template>
          </ZoomableImage>

          <!-- Sideways there is no height for a line of its own -->
          <LivestackHeader
            v-if="isLandscape && hasStacks"
            class="absolute! left-2 top-2 z-30 max-w-[calc(100%-18rem)] rounded-lg bg-surface-1/90 px-3 shadow-lg"
          />

          <!-- The last picture stays in view -->
          <div
            v-if="problem"
            role="alert"
            class="absolute inset-x-2 bottom-2 z-30 mx-auto flex max-w-md items-center gap-2 rounded-lg border border-status-danger/50 bg-surface-1 py-1 pl-3 pr-1 shadow-lg"
            data-testid="livestack-problem"
          >
            <ExclamationTriangleIcon class="h-5 w-5 shrink-0 text-status-danger" />
            <p class="min-w-0 flex-1 py-1 text-sm text-content">{{ problem.text }}</p>
            <button
              v-if="problem.retry"
              type="button"
              class="tns-btn-secondary w-auto! px-3!"
              @click="problem.retry"
            >
              {{ t('components.ninaPluginInstall.retry') }}
            </button>
            <button
              type="button"
              class="flex min-h-touch min-w-10 items-center justify-center text-content-muted"
              :aria-label="t('common.close')"
              @click="problem = null"
            >
              <XMarkIcon class="h-5 w-5" />
            </button>
          </div>
        </div>

        <!-- Below the picture, so it never covers what is being stretched -->
        <div
          v-if="showHistogram && livestackStore.currentImageUrl"
          class="shrink-0 overflow-y-auto scrollbar-thin border-t border-line"
          :class="isLandscape ? 'max-h-[45%]' : 'max-h-[60%]'"
        >
          <HistogramChart
            :imageUrl="livestackStore.currentImageUrl"
            :regionStats="regionStatsPanel"
            :height="isLandscape ? '96px' : '130px'"
            collapsibleStats
            toolbarInChart
            class="rounded-none! border-0!"
          />
        </div>
      </div>

      <LivestackControls @problem="problem = $event" />
    </div>
  </div>
</template>

<script setup>
import { ref, watch, computed, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ExclamationTriangleIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import apiService from '@/services/apiService';
import { livestack } from '@/services/rig/rigConnections';
import HistogramChart from '@/components/helpers/HistogramChart.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import ZoomableImage from '@/components/helpers/ZoomableImage.vue';
import { useOrientation } from '@/composables/useOrientation';
import { usePolling } from '@/composables/usePolling';
import { useRawStretch } from '@/composables/useRawStretch';
import { useRegionStats } from '@/composables/useRegionStats';
import { useStageWindow } from '@/composables/useStageWindow';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { downloadImage as downloadImageHelper } from '@/utils/imageDownloader';
import LivestackControls from '../components/LivestackControls.vue';
import LivestackHeader from '../components/LivestackHeader.vue';
import { useLivestackStore } from '../store/livestackStore.js';
import { listenToLivestack } from '../utils/livestackEvents.js';

const MINIMUM_API_VERSION = '2.2.12.0';
// The socket does not deliver every update, so the state is read as well
const REFRESH_MS = 10000;
const STACK_EVENTS = ['STACK-UPDATED', 'STACK-RGB-CREATED', 'STACK-RGB-REMOVED'];

const { t } = useI18n();
const router = useRouter();
const livestackStore = useLivestackStore();
const store = apiStore();
const settingsStore = useSettingsStore();
const { isLandscape } = useOrientation();
const { stageWindowStyle } = useStageWindow();

const ready = ref(false);
const isLoading = ref(false);
// { text, retry, picture } - what went wrong last, shown over the picture
const problem = ref(null);
const showHistogram = ref(false);

// Asked in every pass: v3 needs no ninaAPI, and may take over only after the page was opened
const isVersionTooOld = () =>
  !livestack.isDelivered() &&
  !store.checkVersionNewerOrEqual(store.currentApiVersion, MINIMUM_API_VERSION);
const versionTooOld = ref(isVersionTooOld());
const hasStacks = computed(() => livestackStore.activeImages.length > 0);

const livestackRawSource = () =>
  livestackStore.currentImageTarget && livestackStore.currentImageFilter
    ? {
        kind: 'livestack',
        target: livestackStore.currentImageTarget,
        filter: livestackStore.currentImageFilter,
      }
    : null;
// Every stack update replaces currentImageUrl; the old entry is released with it.
const { displayUrl: stretchedImageUrl, rendering: stretchRendering } = useRawStretch(
  () => livestackStore.currentImageUrl,
  livestackRawSource,
  showHistogram,
  { releaseOnChange: true, releaseOnUnmount: true }
);
// Statistics of the loupe's region, shown next to the loupe (and marked on the histogram).
const loupeState = ref({ active: false, region: null });
const { panel: regionStatsPanel } = useRegionStats(
  () => livestackStore.currentImageUrl,
  livestackRawSource,
  loupeState
);
const imageAltText = computed(() =>
  t('plugins.livestack.image_alt', { filter: livestackStore.selectedFilter?.label ?? '' })
);

const emptyState = computed(() => {
  // Stacks are there, but only the RGB ones are to be shown
  if (livestackStore.availableImages.length) {
    return {
      title: t('plugins.livestack.empty.no_rgb'),
      text: t('plugins.livestack.empty.no_rgb_hint'),
      action: {
        label: t('plugins.livestack.empty.show_all'),
        run: () => livestackStore.setShowFilters(true),
      },
    };
  }
  const toSequence = {
    label: t('plugins.livestack.empty.to_sequence'),
    run: () => router.push('/sequence'),
  };
  if (livestackStore.status === 'running') {
    return {
      title: t('plugins.livestack.empty.waiting'),
      text: t('plugins.livestack.empty.waiting_hint'),
      action: toSequence,
    };
  }
  return {
    title: t('plugins.livestack.empty.stopped'),
    text: t('plugins.livestack.empty.stopped_hint'),
  };
});

// --- Picture ---
const keyOf = (stack) => (stack ? JSON.stringify([stack.target, stack.filter]) : '');
let loadingStack = null;
let left = false;

function pictureFailed() {
  problem.value = {
    text: t('plugins.livestack.errors.failed_to_load', {
      filter: livestackStore.selectedFilter?.label ?? '',
    }),
    retry: () => loadPicture(true),
    picture: true,
  };
}

// Loads the picture of the selected stack unless it is already there
async function loadPicture(force = false) {
  const stack = livestackStore.selectedStack;
  if (!stack) {
    loadingStack = null;
    isLoading.value = false;
    livestackStore.clearCurrentImageUrl();
    return;
  }
  const { target, filter, revision } = stack;
  const wanted = `${keyOf(stack)}${revision}`;
  const isShown =
    livestackStore.currentImageUrl &&
    livestackStore.currentImageTarget === target &&
    livestackStore.currentImageFilter === filter &&
    livestackStore.currentImageRevision === revision;
  if (loadingStack === wanted) return;
  if (isShown && !force) {
    // Back to the picture on show while another one was still on its way
    loadingStack = null;
    isLoading.value = false;
    return;
  }

  loadingStack = wanted;
  isLoading.value = true;
  const { CameraWidth, CameraHeight } = store.profileInfo?.FramingAssistantSettings ?? {};
  const longSide = Math.max(CameraWidth, CameraHeight);
  const url = await apiService
    .getLivestackImage(
      target,
      filter,
      settingsStore.camera.imageQuality,
      longSide > 2000 ? 2000 / longSide : 1
    )
    .catch(() => null);

  // Another stack was chosen, or the page was left meanwhile
  if (left || loadingStack !== wanted) {
    if (url) URL.revokeObjectURL(url);
    return;
  }
  loadingStack = null;
  isLoading.value = false;
  if (!url) {
    // An older picture of the same stack may stay, that of another one would carry a wrong name
    if (
      livestackStore.currentImageTarget !== target ||
      livestackStore.currentImageFilter !== filter
    ) {
      livestackStore.clearCurrentImageUrl();
    }
    pictureFailed();
    return;
  }
  if (problem.value?.picture) problem.value = null;
  livestackStore.setCurrentImageUrl(url, target, filter, revision);
}

watch(
  () => {
    const stack = livestackStore.selectedStack;
    return stack ? `${keyOf(stack)}${stack.revision}` : '';
  },
  () => loadPicture()
);

const handleDownload = async (data) => {
  await downloadImageHelper(data.imageData, new Date().toISOString().split('T')[0], {
    folderPrefix: 'TNS-Images',
    filePrefix: 'TNS',
  });
};

// --- State of the rig ---
async function readStatus() {
  const before = livestackStore.status;
  const result = await apiService.livestackStatus().catch(() => null);
  // A start, a stop or an event in the meantime knows better
  if (livestackStore.status !== before || before === 'waiting') return;
  if (result?.Success && result.Response) livestackStore.status = result.Response.toLowerCase();
}

async function refresh() {
  versionTooOld.value = isVersionTooOld();
  if (versionTooOld.value || store.isBackendReachable === false) return;
  await Promise.all([readStatus(), livestackStore.checkImageAvailability()]);
  if (left) return;
  ready.value = true;
  // Also tries a picture again that did not come through
  await loadPicture();
}

usePolling(refresh, REFRESH_MS);

const stopListening = listenToLivestack(STACK_EVENTS, async (message) => {
  if (message?.Type !== 'Socket' || !message.Success) return;
  const { Event, Target, Filter } = message.Response ?? {};
  if (Event === 'STACK-UPDATED') {
    await livestackStore.fetchAndUpdateCount(Target, Filter);
  } else if (Event === 'STACK-RGB-CREATED' || Event === 'STACK-RGB-REMOVED') {
    // Another client may have triggered this
    await livestackStore.checkImageAvailability();
    if (store.isPINS) await livestackStore.loadRgbCandidates();
  }
});

onBeforeUnmount(() => {
  left = true;
  stopListening();
});
</script>
