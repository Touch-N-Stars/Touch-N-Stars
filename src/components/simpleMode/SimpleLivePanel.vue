<template>
  <!-- The stage of the start page: the newest picture fills the stage window like on the camera
       page (pinch to zoom, the zoom survives the next picture), and everything else floats on it,
       like the main screen of an all-in-one box. The start page is the camera in the simple mode,
       so every picture lands here: test pictures, focusing, the plan's frames.
       Slots: a chip at the top (`overlay-top`, `overlay-bottom`, with the exposure progress),
       banners below it (`top`), and a floating panel at the bottom (default slot, `actions`).
       The panel's `footer` holds the main action: it never scrolls away, so the one thing to do
       now is always on the screen and always in the same place.
       `testPicture` puts the test picture controls at the top of the panel (not while the plan
       runs: the camera is the plan's then). The histogram, sharpness trend and camera values
       only show with `details`. -->
  <section
    ref="stageEl"
    class="fixed z-10 overflow-hidden rounded-[var(--stage-radius)] bg-ground"
    :style="stageWindowStyle"
  >
    <!-- No own background: the stage's ground shows, darker than the bars around it, like
         on the camera page. On a phone the chip and the panel span the stage, so the picture
         takes the free space between them instead of hiding behind the panel. -->
    <div class="absolute inset-x-0" :style="pictureBox" data-testid="stage-picture">
      <ZoomableImage
        :imageData="pictureUrl"
        height="100%"
        :showDownload="false"
        :showFullscreen="false"
        :showCrosshair="false"
        :showLoupe="false"
        :altText="$t('components.simpleMode.live.lastPicture')"
      >
        <template #placeholder>
          <p v-if="manualFocus" role="status" class="p-2 text-center text-sm text-content">
            {{ focusStatus || $t('components.simpleMode.live.firstPicture') }}
          </p>
          <Spinner v-else-if="loadingPicture" size="lg" class="text-accent" />
          <!-- The logo in a picture frame, so the empty stage reads as the place of the first
               picture. Without room for it (a phone, where the panel needs the space) only the
               text stays; above an opened panel not even that. -->
          <div v-else class="w-full h-full p-2" :class="tall && !wide ? 'hidden' : ''">
            <div
              class="flex flex-col items-center justify-center gap-2 w-full h-full overflow-hidden rounded-card border-2 border-dashed border-line-strong p-3 text-center text-content-muted"
            >
              <img
                v-if="roomForLogo"
                :src="logoUrl"
                alt="Touch'N'Stars"
                class="w-44 max-h-44 min-h-0 flex-1 object-contain opacity-50"
              />
              <span class="shrink-0 flex items-center gap-2 text-sm font-semibold text-content">
                <CameraIcon class="w-5 h-5 shrink-0 text-accent" />
                {{ $t(placeholderKey) }}
              </span>
              <span v-if="placeholderHintKey && roomForLogo" class="shrink-0 text-xs">
                {{ $t(placeholderHintKey) }}
              </span>
            </div>
          </div>
        </template>
      </ZoomableImage>
      <!-- While the focuser moves the old picture stays, to compare the stars with and to keep the
           zoom; the note says that it is old. -->
      <div
        v-if="manualFocus && pictureUrl"
        class="absolute inset-0 z-10 flex flex-col items-center justify-between p-1 text-xs text-content pointer-events-none"
      >
        <span role="status">
          <span
            v-if="focusStatus"
            class="flex items-center gap-2 rounded-control bg-surface-1/90 px-3 py-1"
          >
            <Spinner v-if="hold || takingPicture" size="sm" class="text-accent" />
            {{ focusStatus }}
          </span>
        </span>
        <span
          v-if="numbers"
          class="rounded-control bg-surface-1/90 px-3 py-1 font-semibold tabular-nums"
        >
          {{ numbers }}
        </span>
      </div>
    </div>

    <!-- No loading overlay: with short exposures it would cover the picture every few
         seconds; the old picture stays until the new one is there. -->
    <!-- On top of the picture, but let pinch and pan through except where there is
         something to tap. A floating chip like the camera page's controls. -->
    <div
      ref="topEl"
      :style="sideBySide ? { right: widePanelWidth } : {}"
      class="absolute top-0 inset-x-0 z-30 flex flex-col gap-2 p-2 pointer-events-none"
    >
      <div class="rounded-control bg-surface-1/90 shadow-lg overflow-hidden text-content text-left">
        <p v-if="manualFocus && !compactFocus" class="px-3 py-2 text-xs">
          {{ $t('components.simpleMode.manualFocus.hint') }}
        </p>
        <div
          v-if="$slots['overlay-top']"
          class="flex items-start justify-between gap-3 px-3 pt-2"
          :class="$slots['overlay-bottom'] ? '' : 'pb-2'"
        >
          <slot
            name="overlay-top"
            :caption="pictureUrl ? caption : ''"
            :ago="pictureUrl ? ago : ''"
            :numbers="pictureUrl ? numbers : ''"
          />
        </div>
        <div v-if="$slots['overlay-bottom']" class="flex items-center gap-2 px-3 py-1.5">
          <slot name="overlay-bottom" />
        </div>
        <div class="h-1 bg-surface-3">
          <div
            v-if="store.cameraInfo.IsExposing"
            class="h-full bg-accent transition-[width] duration-500"
            :style="{ width: `${Math.min(100, Math.max(0, cameraStore.exposureProgress))}%` }"
          ></div>
        </div>
      </div>
      <div v-if="$slots.top" class="pointer-events-auto">
        <slot name="top" />
      </div>
    </div>

    <!-- The panel floats on the picture - across the stage on a phone, in the bottom right
         corner on a wider screen - and keeps its own scroll, so the picture never scrolls away.
         `tall` lets it grow when opened. Only the middle scrolls: the header (the way to fold it
         again) and the footer (the main action) stay. -->
    <div
      ref="panelEl"
      class="absolute z-30 right-2 flex flex-col overflow-hidden bg-ground/70 backdrop-blur-md rounded-card border border-line shadow-lg shadow-black"
      :class="wide ? 'w-96 max-w-[60%]' : 'left-2'"
      :style="panelStyle"
    >
      <div v-if="$slots.header" class="shrink-0 p-3 pb-0">
        <slot name="header" />
      </div>

      <div
        ref="scrollEl"
        class="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col empty:hidden"
        :class="compactFocus ? 'p-1 gap-1' : 'p-3 gap-3'"
      >
        <!-- Test picture: what the camera sees now, once or in a loop (focusing by hand) -->
        <div v-if="showTestPicture" class="flex gap-2">
          <label for="simple-mode-exposure" class="sr-only">
            {{ $t('components.simpleMode.live.exposure') }}
          </label>
          <select
            id="simple-mode-exposure"
            class="tns-select w-20! min-[380px]:w-24! shrink-0"
            :value="exposureTime"
            :disabled="store.cameraInfo.IsExposing"
            @change="settingsStore.camera.exposureTime = Number($event.target.value)"
          >
            <option v-for="seconds in exposureChoices" :key="seconds" :value="seconds">
              {{ seconds }} s
            </option>
          </select>
          <button
            v-if="!store.cameraInfo.IsExposing && !cameraStore.isLooping"
            type="button"
            class="tns-btn-secondary px-2!"
            :disabled="cameraStore.loading || hold || manualFocus?.ending"
            @click="takeTestPicture({ loop: !!manualFocus })"
          >
            <CameraIcon v-if="!manualFocus" class="hidden min-[380px]:block w-5 h-5 shrink-0" />
            {{
              $t(
                manualFocus
                  ? 'components.simpleMode.manualFocus.resume'
                  : 'components.simpleMode.live.testPicture'
              )
            }}
          </button>
          <button
            v-else
            type="button"
            class="tns-btn-danger"
            :disabled="manualFocus?.ending || hold"
            @click="stopTestPictures"
          >
            {{
              $t(
                manualFocus
                  ? 'components.simpleMode.manualFocus.pause'
                  : 'components.simpleMode.live.abort'
              )
            }}
          </button>
          <!-- Focusing with the motor always loops, so the toggle gives way to the way out -->
          <slot name="test-picture-end">
            <button
              type="button"
              class="tns-btn-secondary w-auto! shrink-0 px-3!"
              :class="cameraStore.isLooping ? 'border-accent! text-accent!' : ''"
              :aria-pressed="cameraStore.isLooping"
              :aria-label="$t('components.simpleMode.live.loop')"
              :title="$t('components.simpleMode.live.loop')"
              :disabled="hold"
              @click="toggleLoop"
            >
              <ArrowPathIcon class="w-5 h-5" />
            </button>
          </slot>
        </div>

        <slot />

        <!-- Histogram of the shown picture: where the sky background sits, and how many pixels
           are at the darkest and brightest value (clipped background, saturated stars) -->
        <div v-if="histogram && details" class="flex flex-col gap-1">
          <div class="flex items-baseline justify-between gap-2">
            <span class="tns-label">{{ $t('components.simpleMode.live.histogram') }}</span>
            <span class="text-xs text-content-faint tabular-nums">
              {{ histogram.lo }} – {{ histogram.hi }} ADU
            </span>
          </div>
          <svg
            :viewBox="`0 0 ${HIST_W} ${HIST_H}`"
            preserveAspectRatio="none"
            class="w-full h-14 rounded-chip bg-surface-2"
            role="img"
            :aria-label="$t('components.simpleMode.live.histogram')"
          >
            <polygon
              :points="histogramPoints"
              fill="var(--color-accent)"
              fill-opacity="0.35"
              stroke="var(--color-accent)"
              stroke-width="1.5"
              vector-effect="non-scaling-stroke"
              stroke-linejoin="round"
            />
          </svg>
          <!-- Say what the curve is: a cut of the linear axis can be mistaken for a stretch -->
          <p class="text-xs text-content-faint">
            {{ $t('components.simpleMode.live.histogramHint') }}
          </p>
          <div class="grid grid-cols-2 gap-2">
            <div class="tns-stat-tile min-w-0">
              <span class="tns-stat-label">{{ $t('components.simpleMode.live.min') }}</span>
              <span class="tns-stat-value">{{ histogram.min }}</span>
              <span class="text-[11px] leading-tight text-content-muted">
                {{
                  $t(
                    'components.simpleMode.live.pixels',
                    { count: formatCount(histogram.minCount) },
                    histogram.minCount
                  )
                }}
              </span>
            </div>
            <div
              class="tns-stat-tile min-w-0"
              :class="histogram.saturated ? 'tns-stat-tile-warn' : ''"
            >
              <span class="tns-stat-label">{{ $t('components.simpleMode.live.max') }}</span>
              <span class="tns-stat-value">{{ histogram.max }}</span>
              <span class="text-[11px] leading-tight text-content-muted">
                {{
                  $t(
                    histogram.saturated
                      ? 'components.simpleMode.live.pixelsSaturated'
                      : 'components.simpleMode.live.pixels',
                    { count: formatCount(histogram.maxCount) },
                    histogram.maxCount
                  )
                }}
              </span>
            </div>
          </div>
        </div>

        <!-- Sharpness over the night and the default gain, offset and readout mode of the test
           picture and the plan. While the plan runs the trend lives in the status bar's focus
           panel instead. -->
        <template v-if="testPicture && details">
          <SimpleHfrTrend />
          <SimpleCameraSettings v-if="store.cameraInfo.Connected" />
        </template>

        <slot name="actions" />
      </div>

      <!-- Opaque, so text scrolling under it cannot be mistaken for part of the action -->
      <div
        v-if="$slots.footer"
        ref="footerEl"
        class="shrink-0 border-t border-line bg-ground first:border-t-0"
        :class="compactFocus ? 'p-1' : 'p-3'"
      >
        <slot name="footer" />
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowPathIcon, CameraIcon } from '@heroicons/vue/24/outline';
import logoUrl from '@/assets/Logo_TouchNStars_600x600.png';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { useCameraStore } from '@/store/cameraStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useImagetStore } from '@/store/imageStore';
import { usePolling } from '@/composables/usePolling';
import Spinner from '@/components/helpers/Spinner.vue';
import ZoomableImage from '@/components/helpers/ZoomableImage.vue';
import SimpleHfrTrend from '@/components/simpleMode/SimpleHfrTrend.vue';
import SimpleCameraSettings from '@/components/simpleMode/SimpleCameraSettings.vue';
import { useControlsClearance } from '@/composables/useControlsClearance';
import { useStageWindow } from '@/composables/useStageWindow';
import { histogramSummary, latestPicture } from '@/utils/simpleMode';
import {
  historyEntryKey,
  historyRawSource,
  isHistoryEntryDeleted,
} from '@/utils/imageHistoryUtils';
import { parseRawImage } from '@/utils/rawImage/parseRawImage';
import { localDecimal } from '@/utils/localeNumber';

const props = defineProps({
  // The test picture controls at the top of the panel (while the night is prepared)
  testPicture: { type: Boolean, default: false },
  // Focusing with the motor: only its test pictures count, with their sharpness on the picture
  manualFocus: { type: Object, default: null },
  // No test picture can be started now, e.g. because the focuser moves
  hold: { type: Boolean, default: false },
  // Show the histogram (and with testPicture the sharpness trend and camera values)
  details: { type: Boolean, default: false },
  // Let the panel take more of the stage, for a panel that was opened
  tall: { type: Boolean, default: false },
  // What the empty stage says in its frame
  placeholderKey: { type: String, default: 'components.simpleMode.live.firstPlanPicture' },
  // A second line below it, e.g. what is missing before a picture can come
  placeholderHintKey: { type: String, default: '' },
});
const { stageWindowStyle } = useStageWindow();

// --- Where the picture goes ---------------------------------------------------------------
// On a narrow stage the chip and the panel span it: the picture box ends where they begin, so
// the picture centers in the free space between them. On a wide one the panel sits in a corner
// and the picture keeps the whole stage. Wide goes by width, not orientation (a small desktop
// window counts as landscape, and a side column took all of its width) - but a phone held
// sideways has no height to share between picture and panel, so it counts as wide earlier.
const WIDE_QUERY = '(min-width: 768px), (min-width: 560px) and (max-height: 480px)';
const GAP_PX = 8;
const stageEl = ref(null);
const topEl = ref(null);
const panelEl = ref(null);
const scrollEl = ref(null);
// The main action and the stop stand here, clear of the button of a minimized window
const footerEl = ref(null);
useControlsClearance(footerEl, ref(false));
const stageHeight = ref(0);
const topHeight = ref(0);
const panelHeight = ref(0);
const wideQuery = window.matchMedia(WIDE_QUERY);
const wide = ref(wideQuery.matches);
let resizeObserver = null;
const onWideChange = (event) => (wide.value = event.matches);
function measure() {
  stageHeight.value = stageEl.value?.offsetHeight ?? 0;
  topHeight.value = topEl.value?.offsetHeight ?? 0;
  panelHeight.value = panelEl.value?.offsetHeight ?? 0;
}
onMounted(() => {
  wideQuery.addEventListener('change', onWideChange);
  measure();
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(measure);
    for (const el of [stageEl, topEl, panelEl]) {
      if (el.value) resizeObserver.observe(el.value);
    }
  }
});
onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  wideQuery.removeEventListener('change', onWideChange);
});

// How tall the panel may get. Without a picture there is nothing to cover, so on a phone only a
// strip stays for "your first picture appears here"; a picture takes its room back. The minimum
// keeps a step readable on a stage that is hardly taller than the panel (small or sideways phone).
const EMPTY_STRIP_PX = 64;
// In landscape the focus controls get their own column, including the stop button.
const sideBySide = computed(() => props.manualFocus && wide.value);
const compactFocus = computed(() => sideBySide.value && stageHeight.value < 280);
const widePanelWidth = 'min(24rem, 60%)';
const panelMaxHeight = computed(() => {
  const free = stageHeight.value - topHeight.value - GAP_PX;
  if (props.tall) return Math.min(free, stageHeight.value * 0.85);
  if (!hasPicture.value) return wide.value ? free : free - EMPTY_STRIP_PX;
  const share = wide.value ? 0.55 : 0.5;
  return Math.max(stageHeight.value * share, Math.min(free, wide.value ? 352 : 256));
});
// The on-screen keyboard lies over the stage: lift the panel above it and take the lifted part
// off its height, so the field being typed in stays visible. The bars below the stage count.
const KEYBOARD_LIFT =
  'max(0px, calc(var(--keyboard-inset) - var(--statusbar-height) - env(safe-area-inset-bottom) - var(--stage-inset)))';
const panelStyle = computed(() => ({
  bottom: `calc(${GAP_PX}px + ${KEYBOARD_LIFT})`,
  // Not measured yet: no limit for the one frame before mount
  maxHeight: sideBySide.value
    ? `calc(100% - ${2 * GAP_PX}px - ${KEYBOARD_LIFT})`
    : stageHeight.value
      ? `min(${Math.round(panelMaxHeight.value)}px, calc(${stageHeight.value - topHeight.value - GAP_PX}px - ${KEYBOARD_LIFT}))`
      : undefined,
}));
// The framed logo needs this much; below it the frame holds its text only.
const LOGO_ROOM_PX = 180;
const roomForLogo = computed(
  () =>
    wide.value ||
    stageHeight.value - topHeight.value - panelHeight.value - 2 * GAP_PX >= LOGO_ROOM_PX
);
const pictureBox = computed(() => {
  if (!wide.value) {
    return { top: `${topHeight.value}px`, bottom: `${panelHeight.value + 2 * GAP_PX}px` };
  }
  // The empty frame stays clear of the chip and the panel, a picture goes under them
  if (sideBySide.value || !pictureUrl.value) {
    return {
      top: `${topHeight.value}px`,
      bottom: '0px',
      right: `calc(${widePanelWidth} + ${GAP_PX}px)`,
    };
  }
  return { top: '0px', bottom: '0px' };
});

/** Shows the top of the panel, e.g. when another step comes to lead it. */
function scrollPanelToTop() {
  if (scrollEl.value) scrollEl.value.scrollTop = 0;
}

const { t, locale } = useI18n();
const store = apiStore();
const settingsStore = useSettingsStore();
const cameraStore = useCameraStore();
const sequenceStore = useSequenceStore();
const imageStore = useImagetStore();

const exposureChoices = [1, 2, 3, 5, 10, 15, 30];
const exposureTime = computed(() => {
  const value = Number(settingsStore.camera?.exposureTime);
  return exposureChoices.includes(value) ? value : 2;
});

const isDeleted = (entry, index) =>
  isHistoryEntryDeleted(entry, historyEntryKey(index, entry), imageStore.deletedHistoryKeys);

// When the camera's preview last changed. A preview that was already there when the page
// opened has no known time, so a saved picture wins over it.
const previewAtMs = ref(0);
watch(
  () => imageStore.imageData,
  (url) => {
    if (!url) return;
    previewAtMs.value = Date.now();
    awaitPreviewStars();
  }
);

// The store fetches the preview's statistics once, as soon as the picture is there; the star
// analysis (HFR, stars) usually finishes a moment later, so that fetch only has the histogram
// values. Ask again a few times until HFR and stars arrive.
const STAR_STATS_RETRIES = 6;
const STAR_STATS_DELAY_MS = 2000;
let starStatsTimer = null;
function awaitPreviewStars(attempt = 0) {
  clearTimeout(starStatsTimer);
  starStatsTimer = setTimeout(async () => {
    starStatsTimer = null;
    if (num(store.lastImageStats?.HFR) !== null) return;
    await store.fetchLastImageStats();
    if (num(store.lastImageStats?.HFR) === null && attempt + 1 < STAR_STATS_RETRIES) {
      awaitPreviewStars(attempt + 1);
    }
  }, STAR_STATS_DELAY_MS);
}
onBeforeUnmount(() => clearTimeout(starStatsTimer));

// When the newest saved picture appeared here, on this device's clock like previewAtMs.
// Entries that were there when the page opened keep null (their own date then counts).
const historyArrivedAtMs = ref(null);
watch(
  () => (Array.isArray(store.imageHistoryInfo) ? store.imageHistoryInfo.length : 0),
  (length, previous) => {
    if (previous !== undefined && length > previous) historyArrivedAtMs.value = Date.now();
  },
  { immediate: true }
);

// A test picture is one this panel asked for; everything else that lands in the camera's
// preview (plan frames, plate solves of polar alignment and centering) is not.
const ownCapture = ref(null);
const OWN_CAPTURE_SLACK_MS = 60000;

const previewIsOwn = computed(() => {
  const own = ownCapture.value;
  if (!own || !imageStore.imageData) return false;
  // The camera store takes the looped pictures by itself, after the one asked for here
  if (cameraStore.isLooping && previewAtMs.value >= own.atMs) return true;
  const delay = previewAtMs.value - own.atMs;
  return delay >= 0 && delay <= own.exposure * 1000 + OWN_CAPTURE_SLACK_MS;
});

const picture = computed(() => {
  // Without this a saved picture could step in while the loop pauses for a move
  if (props.manualFocus && imageStore.imageData) {
    return { source: 'preview', atMs: previewAtMs.value };
  }
  return latestPicture({
    preview: imageStore.imageData
      ? { url: imageStore.imageData, atMs: previewAtMs.value, own: previewIsOwn.value }
      : null,
    history: store.imageHistoryInfo,
    isDeleted,
    historyArrivedAtMs: historyArrivedAtMs.value,
  });
});

// Known before the file is loaded, so the panel does not jump once it is
const hasPicture = computed(() => Boolean(picture.value));

const previewIsTestPicture = computed(
  () => previewIsOwn.value && picture.value?.source === 'preview'
);

// Saved pictures are fetched by index; one at a time, the newest request wins.
const historyUrl = ref(null);
const loadingPicture = ref(false);
let loadGeneration = 0;
watch(
  () => (picture.value?.source === 'history' ? picture.value.index : null),
  async (index) => {
    if (index === null) return;
    const generation = ++loadGeneration;
    loadingPicture.value = true;
    try {
      const url = await imageStore.getImageByIndex(index);
      if (generation === loadGeneration) historyUrl.value = url;
    } catch (error) {
      console.error('[Simple mode] loading the last picture failed', error);
    } finally {
      if (generation === loadGeneration) loadingPicture.value = false;
    }
  },
  { immediate: true }
);

// Keeping the old frame preserves zoom. Pausing the loop does not make that frame current.
const takingPicture = computed(
  () => cameraStore.loading || cameraStore.isLooping || store.cameraInfo.IsExposing
);
const focusStatus = computed(() => {
  if (props.hold) return t('components.simpleMode.manualFocus.moving');
  if (!props.manualFocus?.pictureOutdated) return '';
  if (takingPicture.value) return t('components.simpleMode.manualFocus.waiting');
  return pictureUrl.value ? t('components.simpleMode.manualFocus.outdated') : '';
});

const pictureUrl = computed(() => {
  if (!picture.value) return null;
  return picture.value.source === 'preview' ? imageStore.imageData : historyUrl.value;
});

// The numbers of the shown picture: the history entry, or the preview's prepared statistics.
const stats = computed(() => {
  if (picture.value?.source === 'history') return picture.value.entry;
  if (picture.value?.source === 'preview') return store.lastImageStats ?? {};
  return {};
});

function num(value) {
  const n = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(n) ? n : null;
}

// Sharpness and star count of the shown picture, for the chip on the stage.
const numbers = computed(() => {
  const hfr = props.manualFocus ? props.manualFocus.previewHfr : num(stats.value.HFR);
  const stars = num(props.manualFocus ? props.manualFocus.previewStats?.Stars : stats.value.Stars);
  const parts = [];
  if (hfr !== null && hfr > 0) {
    parts.push(t('components.simpleMode.live.hfrValue', { hfr: localDecimal(hfr, 2) }));
  }
  if (stars !== null) parts.push(t('components.simpleMode.live.starsValue', { stars }, stars));
  return parts.join(' · ');
});

const caption = computed(() => {
  const s = stats.value;
  const parts = [];
  const name = s.TargetName && s.TargetName !== 'Snapshot' ? s.TargetName : '';
  if (previewIsTestPicture.value || s.ImageType === 'SNAPSHOT') {
    parts.push(t('components.simpleMode.live.preview'));
  }
  // The cockpit names the target above the caption already
  if (name && props.testPicture) parts.push(name);
  // The test picture's exposure is the one picked here; any other preview only says its own
  // exposure if the statistics carry it - the picker value would be a guess.
  const exposure = previewIsTestPicture.value ? ownCapture.value.exposure : num(s.ExposureTime);
  if (exposure !== null) parts.push(`${exposure} s`);
  if (s.Filter) parts.push(s.Filter);
  return parts.join(' · ');
});

// "2 min ago", refreshed by a slow clock while the page is open.
const nowMs = ref(Date.now());
usePolling(() => (nowMs.value = Date.now()), 30000, { immediate: false });
const ago = computed(() => {
  const at = picture.value?.atMs;
  if (!at) return '';
  const minutes = Math.max(0, Math.round((nowMs.value - at) / 60000));
  return minutes < 1
    ? t('components.simpleMode.live.justNow')
    : t('components.simpleMode.live.minutesAgo', { minutes });
});

// --- Histogram --------------------------------------------------------------------------
// From the plugin's raw image: its histogram and statistics cover the full frame, while the
// pixel plane is asked for at a token size (only the histogram is used here). One request per
// shown picture; a newer picture cancels the one in flight.
const RAW_MAX_DIM = 16;
const histogram = ref(null);
let histogramAbort = null;
const histogramSource = computed(() => {
  const p = picture.value;
  if (!p) return null;
  if (p.source === 'history') {
    const source = historyRawSource(p.index, p.entry);
    return source ? { key: `history-${p.index}`, source } : null;
  }
  return { key: `prepared-${previewAtMs.value}`, source: { kind: 'prepared' } };
});
watch(
  () => histogramSource.value?.key,
  async () => {
    histogramAbort?.abort();
    const target = histogramSource.value;
    if (!target) {
      histogram.value = null;
      return;
    }
    const controller = new AbortController();
    histogramAbort = controller;
    try {
      const buffer =
        target.source.kind === 'history'
          ? await apiService.getRawHistoryImage(target.source, RAW_MAX_DIM, controller.signal)
          : await apiService.getRawPreparedImage(RAW_MAX_DIM, controller.signal);
      if (histogramAbort === controller) histogram.value = histogramSummary(parseRawImage(buffer));
    } catch (error) {
      if (controller.signal.aborted) return;
      // An older plugin without raw images: no histogram, the rest of the panel stays.
      histogram.value = null;
      if (error?.rawImageCode !== 'unsupported') {
        console.warn('[Simple mode] histogram not available', error?.message ?? error);
      }
    }
  },
  { immediate: true }
);
onBeforeUnmount(() => histogramAbort?.abort());

const HIST_W = 300;
const HIST_H = 56;
const histogramPoints = computed(() => {
  const bins = histogram.value?.bins ?? [];
  const peak = Math.max(...bins, 1);
  const step = HIST_W / Math.max(bins.length - 1, 1);
  const line = bins.map((count, i) => {
    const y = HIST_H - 2 - (count / peak) * (HIST_H - 4);
    return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
  });
  return [`0,${HIST_H}`, ...line, `${HIST_W},${HIST_H}`].join(' ');
});

const countFormat = computed(() => new Intl.NumberFormat(locale.value));
const formatCount = (count) => countFormat.value.format(count);

// --- Actions ------------------------------------------------------------------------------
const showTestPicture = computed(
  () => props.testPicture && store.cameraInfo.Connected && !sequenceStore.sequenceRunning
);

/** Takes a test picture; with `loop` it goes on until stopped (focusing by hand). */
function takeTestPicture({ loop = cameraStore.isLooping } = {}) {
  if (store.cameraInfo.IsExposing || cameraStore.loading) return;
  cameraStore.isLooping = loop;
  const startedAtMs = Date.now();
  // The camera's default gain (set below the button), the one the plan's exposures use too.
  // -1 leaves it to N.I.N.A., which falls back to the same profile default.
  const readSettings = () => {
    ownCapture.value = { atMs: startedAtMs, exposure: exposureTime.value };
    return {
      exposureTime: exposureTime.value,
      gain: store.profileInfo?.CameraSettings?.Gain ?? -1,
    };
  };
  const { exposureTime: exposure, gain } = readSettings();
  cameraStore.capturePhoto(apiService, exposure, gain, false, { readSettings });
}

function stopTestPictures() {
  // Cleared first, so no further picture starts while the abort is on its way
  cameraStore.isLooping = false;
  cameraStore.abortExposure(apiService);
}

// Switching the loop on while idle starts it; switched off, the running picture still finishes.
function toggleLoop() {
  if (cameraStore.isLooping) {
    cameraStore.isLooping = false;
    return;
  }
  if (store.cameraInfo.IsExposing || cameraStore.loading) cameraStore.isLooping = true;
  else takeTestPicture({ loop: true });
}

defineExpose({ takeTestPicture, scrollPanelToTop });

onMounted(() => {
  // The preview's numbers are only fetched after a capture; fetch them once for a preview
  // that already exists from earlier in this session.
  if (imageStore.imageData && num(store.lastImageStats?.HFR) === null) awaitPreviewStars();
});
</script>
