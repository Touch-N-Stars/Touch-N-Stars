<template>
  <div>
    <SubNav
      v-if="!inlineSettings"
      :items="[
        { name: $t('components.guider.title'), value: 'showGuiding' },
        { name: $t('components.camera.settings'), value: 'showSettings' },
      ]"
      v-model:activeItem="currentTab"
    />
    <div
      v-if="currentTab === 'showGuiding'"
      class="flex flex-col overflow-hidden"
      :style="containerStyle"
      data-testid="phd2-view"
    >
      <div
        v-if="!store.guiderInfo.Connected"
        class="m-2 shrink-0 p-3 bg-status-danger/10 border border-status-danger/40 rounded-control"
      >
        <p class="text-status-danger font-medium text-center">
          {{ $t('components.guider.notConnected') }}
        </p>
      </div>

      <!-- Buttons and camera picture share this area, see arrangeControls() -->
      <div ref="areaRef" class="relative flex-1 min-h-0">
        <div
          class="absolute z-30 grid gap-1 p-1 *:w-full! *:min-w-0! *:px-0!"
          :class="controlsBeside ? 'top-0 right-0' : 'top-0 inset-x-0 justify-center'"
          :style="controlsStyle"
          data-testid="phd2-buttons"
        >
          <button
            v-if="canStart"
            @click="startLooping"
            class="tns-btn-secondary"
            :aria-label="$t('components.guider.native.controls.loop')"
            :title="$t('components.guider.native.controls.loop')"
          >
            <ArrowPathIcon
              :class="store.guiderInfo.State === 'Looping' ? 'animate-spin' : ''"
              class="w-5 h-5"
            />
          </button>

          <button
            v-if="canStart"
            @click="startGuiding"
            class="tns-btn-primary"
            :aria-label="$t('components.guider.start')"
            :title="$t('components.guider.start')"
          >
            <Spinner v-if="isProcessing" size="sm" />
            <svg v-else class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
              <polygon points="5,3 19,12 5,21" />
            </svg>
          </button>

          <!-- Always there -->
          <button
            @click="stopGuiding"
            class="tns-btn-danger"
            :aria-label="$t('components.guider.stop')"
            :title="$t('components.guider.stop')"
          >
            <StopIcon class="w-5 h-5" />
          </button>

          <!-- Star image and profile -->
          <button
            v-if="phd2Connected"
            @click="showStarImage = !showStarImage"
            class="tns-btn-secondary"
            :class="{ 'border-accent': showStarImage }"
            :aria-pressed="showStarImage"
            :title="
              showStarImage
                ? $t('components.guider.phd2.starComponents.hide')
                : $t('components.guider.phd2.starComponents.show')
            "
          >
            <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
              <path
                v-if="!showStarImage"
                d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
              />
              <path
                v-else
                d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"
              />
            </svg>
          </button>

          <button
            v-if="canSelectStar"
            @click="autoSelectStar"
            class="tns-btn-secondary"
            :class="{ 'border-accent': isAutoSelectingStar }"
            :disabled="isAutoSelectingStar"
            :title="$t('components.guider.phd2.autoSelectStar')"
          >
            <svg
              class="w-5 h-5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              viewBox="0 0 24 24"
            >
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="4" />
              <line x1="12" y1="3" x2="12" y2="6" stroke-linecap="round" />
              <line x1="12" y1="18" x2="12" y2="21" stroke-linecap="round" />
              <line x1="3" y1="12" x2="6" y2="12" stroke-linecap="round" />
              <line x1="18" y1="12" x2="21" y2="12" stroke-linecap="round" />
            </svg>
          </button>

          <button
            v-if="canCalibrate"
            @click="openCalibrationAssistant = true"
            class="tns-btn-secondary text-xs! font-bold!"
            :title="$t('components.guider.calibrationAssistant.title')"
          >
            CAL
          </button>

          <button
            v-if="hasCalibrationData"
            @click="openCalibrationData = true"
            class="tns-btn-secondary"
            :title="$t('components.guider.phd2.reviewCalibration')"
          >
            <svg
              class="w-5 h-5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              viewBox="0 0 24 24"
            >
              <line x1="3" y1="21" x2="3" y2="3" />
              <line x1="3" y1="21" x2="21" y2="21" />
              <line x1="3" y1="21" x2="10" y2="10" stroke="#4499ff" stroke-width="2" />
              <line x1="3" y1="21" x2="16" y2="6" stroke="#ff4444" stroke-width="2" />
            </svg>
          </button>
          <button
            v-if="inlineSettings"
            type="button"
            class="tns-btn-secondary"
            :aria-label="$t('components.camera.settings')"
            :title="$t('components.camera.settings')"
            data-testid="phd2-open-settings"
            @click="currentTab = 'showSettings'"
          >
            <Cog6ToothIcon class="size-5" />
          </button>
        </div>

        <div ref="pictureRef" class="absolute inset-0" :style="pictureStyle">
          <template v-if="phd2Connected">
            <Phd2Image :show="true" class="opacity-70" @resize="pictureSize = $event" />

            <!-- Calibration step message overlay -->
            <div
              v-if="guiderStore.phd2CalibrationMessage"
              class="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-black/70 rounded-control border border-status-warn/50 backdrop-blur-sm pointer-events-none"
            >
              <span class="text-status-warn text-xs font-medium tracking-wide">{{
                guiderStore.phd2CalibrationMessage
              }}</span>
            </div>

            <!-- Star image and profile, switched by a button. Not interactive: transparent for
                 pointer events so the picture below stays zoomable. -->
            <div
              v-if="showStarImage"
              class="absolute inset-x-0 top-0 z-10 flex justify-center gap-2 p-2 pointer-events-none"
            >
              <div
                :style="starTileStyle"
                class="relative shrink-0 bg-black/80 rounded border border-line-strong"
              >
                <Phd2Guidstar :show="true" class="opacity-95" />
              </div>
              <div
                :style="starTileStyle"
                class="relative shrink-0 bg-black/80 rounded border border-line-strong overflow-hidden"
              >
                <Phd2StarProfile />
              </div>
            </div>
          </template>

          <!-- Bottom left in both orientations, so it never covers the star tiles at the top -->
          <div class="absolute left-2 z-30 pointer-events-none" :style="statusPositionStyle">
            <div
              class="flex items-center gap-2 px-2 py-1 bg-black/30 rounded-control backdrop-blur-sm"
            >
              <div class="status-indicator" :class="statusClasses">
                <div class="status-dot"></div>
              </div>
              <span class="text-xs font-medium" :class="statusTextClasses">
                {{ statusText }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Settings Tab: normal page flow, the App stage already offsets navbar and SubNav -->
    <div v-if="currentTab === 'showSettings'" class="p-2 sm:p-4 flex justify-center">
      <div class="w-full max-w-md landscape:max-w-xl">
        <Phd2Settings />
      </div>
    </div>

    <!-- Calibration Assistant Modal -->
    <CalibrationAssistantModal
      :show="openCalibrationAssistant"
      @close="openCalibrationAssistant = false"
    />

    <!-- Calibration Data Modal -->
    <CalibrationDataModal :show="openCalibrationData" @close="openCalibrationData = false" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useElementSize } from '@vueuse/core';
import { apiStore } from '@/store/store';
import { useGuiderStore } from '@/store/guiderStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useStatusBarStore } from '@/store/statusBarStore';
import { StopIcon, ArrowPathIcon, Cog6ToothIcon } from '@heroicons/vue/24/outline';
import Phd2Settings from '@/components/guider/PHD2/Phd2Settings.vue';
import Phd2Image from '@/components/guider/PHD2/Phd2Image.vue';
import Phd2Guidstar from '@/components/guider/PHD2/Phd2Guidstar.vue';
import Phd2StarProfile from '@/components/guider/PHD2/Phd2StarProfile.vue';
import { arrangeControls, needsInlineSettings } from '@/components/guider/guideGraphLayout';
import Spinner from '@/components/helpers/Spinner.vue';
import SubNav from '@/components/SubNav.vue';
import CalibrationAssistantModal from '@/components/guider/PHD2/CalibrationAssistantModal.vue';
import CalibrationDataModal from '@/components/guider/PHD2/CalibrationDataModal.vue';
import apiService from '@/services/apiService';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { useI18n } from 'vue-i18n';
import { useOrientation } from '@/composables/useOrientation';
import { useStageWindow } from '@/composables/useStageWindow';

const store = apiStore();
const guiderStore = useGuiderStore();
const settingsStore = useSettingsStore();
const statusBarStore = useStatusBarStore();
const { t: $t } = useI18n();
// Exposed to the page so it can hide the guider graph panel on the settings tab
const currentTab = defineModel('tab', { type: String, default: 'showGuiding' });
// Reclaim the tab row for the image on the shortest screens. The settings
// tab still shows the normal navigation, including the way back.
const { orientation } = useOrientation();
const inlineSettings = computed(
  () => currentTab.value === 'showGuiding' && needsInlineSettings(orientation.value)
);
const openCalibrationAssistant = ref(false);
const openCalibrationData = ref(false);
const isProcessing = ref(false);
const showStarImage = ref(false);
const isAutoSelectingStar = ref(false);

const phd2Connected = computed(() => Boolean(guiderStore.phd2Connection?.IsConnected));
const canStart = computed(() => !['Guiding', 'Calibrating'].includes(store.guiderInfo?.State));
const canSelectStar = computed(() => phd2Connected.value && store.guiderInfo?.State === 'Looping');
const canCalibrate = computed(() => phd2Connected.value && store.guiderInfo?.State !== 'Guiding');
const hasCalibrationData = computed(() => phd2Connected.value && store.isPINS);

// The window of the stage, which ends above the guide graph. Any other status bar panel
// lies over the picture.
const { stageWindowStyle } = useStageWindow();
const containerStyle = computed(() => ({
  position: 'fixed',
  ...stageWindowStyle.value,
  ...(!statusBarStore.graphInPage && {
    bottom: 'calc(var(--statusbar-height) + env(safe-area-inset-bottom, 0px) + var(--stage-inset))',
  }),
}));

// The picture never lies under the buttons: they take a strip above it or at its right,
// whichever leaves it larger.
const areaRef = ref(null);
const { width: areaWidth, height: areaHeight } = useElementSize(areaRef);
const pictureSize = ref(null);

const controls = computed(() => {
  const start = canStart.value ? 2 : 0;
  const stop = 1;
  const optional = [inlineSettings, phd2Connected, canSelectStar, canCalibrate, hasCalibrationData];
  return arrangeControls({
    width: areaWidth.value,
    height: areaHeight.value,
    buttons: start + stop + optional.filter(({ value }) => value).length,
    aspect: pictureSize.value ? pictureSize.value.width / pictureSize.value.height : undefined,
  });
});
const controlsBeside = computed(() => controls.value.side === 'right');
const controlsStyle = computed(() => {
  const { perLine, button } = controls.value;
  return controlsBeside.value
    ? {
        gridAutoFlow: 'column',
        gridTemplateRows: `repeat(${perLine}, 3rem)`,
        gridAutoColumns: '3rem',
      }
    : { gridTemplateColumns: `repeat(${perLine}, ${button}px)`, gridAutoRows: '3rem' };
});
const pictureStyle = computed(() => ({
  [controlsBeside.value ? 'right' : 'top']: `${controls.value.thickness}px`,
}));

// Star image and profile stand next to each other at the top of the picture
const STAR_TILE_MAX_WIDTH = 200;
const STAR_TILE_MIN_WIDTH = 80;
const pictureRef = ref(null);
const { width: pictureWidth } = useElementSize(pictureRef);
const starTileStyle = computed(() => {
  const available = pictureWidth.value - 16 /* p-2 */ - 8; /* gap-2 */
  const width = Math.round(
    Math.min(STAR_TILE_MAX_WIDTH, Math.max(STAR_TILE_MIN_WIDTH, available / 2))
  );
  return { width: `${width}px`, height: `${Math.round(width * 0.75)}px` };
});

// Above a status bar panel that lies over the picture
const statusPositionStyle = computed(() => ({
  bottom: statusBarStore.graphInPage ? '0.5rem' : 'calc(var(--status-panel-height) + 0.5rem)',
}));

// Status computed properties
const statusText = computed(() => {
  const state = store.guiderInfo?.State;
  if (!state) return $t('components.guider.status.unknown');

  switch (state) {
    case 'Looping':
      return $t('components.guider.status.looping');
    case 'LostLock':
      return $t('components.guider.status.lostLock');
    case 'Guiding':
      return $t('components.guider.status.guiding');
    case 'Stopped':
      return $t('components.guider.status.stopped');
    case 'Calibrating':
      return $t('components.guider.status.calibrating');
    default:
      return state;
  }
});

const statusClasses = computed(() => {
  const state = store.guiderInfo?.State;
  return {
    'status-guiding': state === 'Guiding',
    'status-calibrating': state === 'Calibrating',
    'status-looping': state === 'Looping',
    'status-error': state === 'LostLock',
    'status-stopped': state === 'Stopped',
    'status-unknown': !state,
  };
});

const statusTextClasses = computed(() => {
  const state = store.guiderInfo?.State;
  return {
    'text-status-ok': state === 'Guiding',
    'text-accent': state === 'Calibrating',
    'text-status-warn': state === 'Looping',
    'text-status-danger': state === 'LostLock',
    'text-content-muted': state === 'Stopped',
    'text-content-faint': !state,
  };
});

// Start guiding function
async function startGuiding() {
  if (guiderStore.isDarkLibraryBuildActive) return;
  isProcessing.value = true;
  try {
    const response = await apiService.guiderStart(settingsStore.guider.phd2ForceCalibration);
    if (reportBackendRefusal(response, 'components.backendErrors.guidingStart')) return;
    console.log(
      'Guider started',
      settingsStore.guider.phd2ForceCalibration
        ? 'with forced calibration'
        : 'without forced calibration'
    );
  } catch (error) {
    console.error('Error during guider start:', error.response?.data || error);
  } finally {
    isProcessing.value = false;
  }
}

// Start guiding function
async function startLooping() {
  if (guiderStore.isDarkLibraryBuildActive) return;
  try {
    const response = await apiService.setPHD2StartLooping();
    if (reportBackendRefusal(response, 'components.backendErrors.guiderLoop')) return;
    console.log('[PHD2] Start looping');
  } catch (error) {
    console.error('[PHD2] Error while starting to loop:', error);
  }
}

async function stopGuiding() {
  if (guiderStore.isDarkLibraryBuildActive) return;
  try {
    const response = store.checkVersionNewerOrEqual(store.currentTnsPluginVersion, '1.1.4.0')
      ? await apiService.setPHD2StopGuiding()
      : await apiService.guiderAction('stop');
    if (reportBackendRefusal(response, 'components.backendErrors.guidingStop')) return;
    console.log('[PHD2] Guiding stopped');
  } catch (error) {
    console.error('[PHD2] Error while stopping guiding:', error);
  } finally {
    isProcessing.value = false;
  }
}

async function autoSelectStar() {
  if (guiderStore.isDarkLibraryBuildActive) return;
  isAutoSelectingStar.value = true;
  try {
    const response = await apiService.findPhd2Star();
    if (reportBackendRefusal(response, 'components.backendErrors.guideStarSelect')) return;
    console.log('[PHD2] Auto-selected guide star');
  } catch (error) {
    console.error('[PHD2] Error auto-selecting star:', error);
  } finally {
    isAutoSelectingStar.value = false;
  }
}
</script>

<style scoped>
@reference '../../../assets/tailwind.css';
.status-indicator {
  @apply relative w-4 h-4 rounded-full flex items-center justify-center;
}

.status-dot {
  @apply w-3 h-3 rounded-full animate-pulse;
}

.status-guiding .status-dot {
  @apply bg-status-ok shadow-lg shadow-status-ok/50;
}

.status-calibrating .status-dot {
  @apply bg-accent shadow-lg shadow-accent/50;
}

.status-looping .status-dot {
  @apply bg-status-warn shadow-lg shadow-status-warn/50;
}

.status-error .status-dot {
  @apply bg-status-danger shadow-lg shadow-status-danger/50;
}

.status-stopped .status-dot {
  @apply bg-content-muted shadow-lg shadow-content-muted/50;
  animation: none;
}

.status-unknown .status-dot {
  @apply bg-content-faint shadow-lg shadow-content-faint/50;
  animation: none;
}
</style>
