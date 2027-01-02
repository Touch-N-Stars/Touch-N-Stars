<template>
  <div>
    <SubNav
      :items="[
        { name: $t('components.guider.title'), value: 'showGuiding' },
        { name: $t('components.camera.settings'), value: 'showSettings' },
      ]"
      v-model:activeItem="currentTab"
    />
    <!-- Upright the picture stands between the state and the bar. Sideways both share the row at
         the top, because the guider graph covers the lower part of the picture there. -->
    <div
      v-if="currentTab === 'showGuiding'"
      class="flex overflow-hidden"
      :class="isLandscape ? 'flex-col' : 'flex-col-reverse'"
      :style="containerStyle"
    >
      <div
        class="relative z-30 flex shrink-0 gap-x-4 gap-y-2 bg-ground px-4 py-2"
        :class="isLandscape ? 'items-start' : 'flex-col'"
      >
        <GuiderState v-if="store.guiderInfo.Connected && isLandscape" class="min-w-0 flex-1 py-2" />
        <GuiderActionBar
          v-if="store.guiderInfo.Connected"
          inline
          :class="{ 'w-3/5 max-w-xl shrink-0': isLandscape }"
          :main="actions.main"
          :more="actions.more"
          :pending="pending"
          :disabled="guiderStore.isDarkLibraryBuildActive"
          :starShown="showStarImage"
          @run="perform"
        />
        <div
          v-else
          class="w-full rounded-control border border-status-danger/40 bg-status-danger/10 p-4"
        >
          <p class="text-center font-medium text-status-danger">
            {{ $t('components.guider.notConnected') }}
          </p>
          <ConnectDevice device="guider" class="mt-3" />
        </div>
      </div>

      <div class="relative min-h-0 flex-1 overflow-hidden">
        <!-- PHD2 Image Background -->
        <div v-if="guiderStore.phd2Connection?.IsConnected" class="absolute inset-0 w-full h-full">
          <!-- PHD2 Hintergrundbild immer sichtbar -->
          <Phd2Image :show="true" class="opacity-70" />

          <!-- Calibration step message overlay -->
          <div
            v-if="guiderStore.phd2CalibrationMessage"
            class="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-black/70 rounded-control border border-status-warn/50 backdrop-blur-sm pointer-events-none"
          >
            <span class="text-status-warn text-xs font-medium tracking-wide">{{
              guiderStore.phd2CalibrationMessage
            }}</span>
          </div>

          <!-- Star Components overlay (über Button ein-/ausblendbar) -->
          <!-- Not interactive: keep it transparent so the image below stays zoomable -->
          <div v-if="showStarImage" class="absolute inset-0 pointer-events-none">
            <div class="absolute inset-0">
              <!-- Star Components oben -->
              <div class="p-4 flex gap-4 justify-center relative z-10" :style="starContainerStyle">
                <!-- Star Image links -->
                <div
                  :style="responsiveStarImageStyle"
                  class="relative shrink-0 bg-black/80 rounded border border-line-strong"
                >
                  <Phd2Guidstar :show="true" class="opacity-95" />
                </div>

                <!-- Star Profile rechts -->
                <div
                  :style="responsiveStarProfileStyle"
                  class="relative shrink-0 bg-black/80 rounded border border-line-strong overflow-hidden"
                >
                  <Phd2StarProfile />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <GuiderState
        v-if="store.guiderInfo.Connected && !isLandscape"
        class="relative z-30 shrink-0 bg-ground px-4 py-2"
      />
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
import ConnectDevice from '@/components/equipment/ConnectDevice.vue';
import { ref, computed } from 'vue';
import { apiStore } from '@/store/store';
import { useGuiderStore } from '@/store/guiderStore';
import Phd2Settings from '@/components/guider/PHD2/Phd2Settings.vue';
import Phd2Image from '@/components/guider/PHD2/Phd2Image.vue';
import Phd2Guidstar from '@/components/guider/PHD2/Phd2Guidstar.vue';
import Phd2StarProfile from '@/components/guider/PHD2/Phd2StarProfile.vue';
import GuiderActionBar from '@/components/guider/GuiderActionBar.vue';
import GuiderState from '@/components/guider/GuiderState.vue';
import SubNav from '@/components/SubNav.vue';
import CalibrationAssistantModal from '@/components/guider/PHD2/CalibrationAssistantModal.vue';
import CalibrationDataModal from '@/components/guider/PHD2/CalibrationDataModal.vue';
import { useGuiderCommands } from '@/composables/useGuiderCommands';
import { useOrientation } from '@/composables/useOrientation';

const store = apiStore();
const guiderStore = useGuiderStore();
const { isLandscape, orientation } = useOrientation();
// Exposed to the page so it can hide the guider graph panel on the settings tab
const currentTab = defineModel('tab', { type: String, default: 'showGuiding' });
const { actions, pending, run } = useGuiderCommands();
const openCalibrationAssistant = ref(false);
const openCalibrationData = ref(false);
const showStarImage = ref(false);

const containerStyle = computed(() => {
  if (isLandscape.value) {
    // Landscape: Full viewport minus sidebar, go to bottom
    return {
      position: 'fixed',
      top: 'var(--subnav-offset)', // Start below the fixed SubNav
      left: 'var(--nav-width)', // Start after the navbar sidebar
      right: '0',
      bottom: '0', // Go all the way to bottom
      width: 'auto',
      height: 'auto',
    };
  } else {
    // Portrait: Full viewport minus navbar, SubNav, status bar and the open guider graph,
    // so the picture is never behind the graph
    return {
      position: 'fixed',
      top: 'calc(var(--nav-top) + var(--subnav-offset))', // Start after navbar + SubNav
      left: '0',
      right: '0',
      bottom:
        'max(var(--above-statusbar), calc(env(safe-area-inset-bottom, 0px) + var(--statusbar-height) + var(--status-panel-height) + var(--stage-inset)))',
      width: 'auto',
      height: 'auto',
    };
  }
});

// Responsive Größen für Star Components: beide Orientierungen zeigen die Kacheln
// horizontal nebeneinander oben, die Breite richtet sich nach dem freien Platz.
const STAR_TILE_MAX_WIDTH = 200;
const STAR_TILE_MIN_WIDTH = 110;
const responsiveStarSize = computed(() => {
  const available = orientation.value.width - 32 /* p-4 */ - 16; /* gap */
  const width = Math.round(
    Math.min(STAR_TILE_MAX_WIDTH, Math.max(STAR_TILE_MIN_WIDTH, available / 2))
  );
  return { width, height: Math.round(width * 0.75) };
});

const responsiveStarImageStyle = computed(() => ({
  width: `${responsiveStarSize.value.width}px`,
  height: `${responsiveStarSize.value.height}px`,
}));

const responsiveStarProfileStyle = computed(() => ({
  width: `${responsiveStarSize.value.width}px`,
  height: `${responsiveStarSize.value.height}px`,
}));

const starContainerStyle = computed(() => ({
  height: `${responsiveStarSize.value.height + 16}px`, // Höhe + Padding
}));

/** The buttons that open something on this page; the others are commands. */
function perform(action) {
  if (action === 'star') showStarImage.value = !showStarImage.value;
  else if (action === 'calibrationAssistant') openCalibrationAssistant.value = true;
  else if (action === 'calibrationData') openCalibrationData.value = true;
  else return run(action);
}
</script>
