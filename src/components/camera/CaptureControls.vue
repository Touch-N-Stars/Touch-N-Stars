<template>
  <div
    ref="controls"
    class="shrink-0 bg-ground"
    :class="
      isLandscape
        ? 'flex w-30 items-center border-l border-line overflow-y-auto scrollbar-thin'
        : 'border-t border-line px-2 pb-1'
    "
  >
    <!-- What the next picture is taken with; a tap opens the ruler or the choices -->
    <div
      class="flex"
      :class="isLandscape ? 'h-full max-h-96 w-15 flex-col justify-evenly' : 'w-full'"
    >
      <button
        v-for="{ id, label, value } in values"
        :key="id"
        type="button"
        class="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center transition-colors"
        :class="[
          isLandscape ? 'max-h-16 border-r-2' : 'border-b-2',
          active === id ? 'border-accent text-accent' : 'border-transparent text-content',
        ]"
        :aria-expanded="active === id"
        :data-testid="`capture-${id}`"
        @click="active = active === id ? '' : id"
      >
        <Spinner
          v-if="changing[id]"
          size="sm"
          class="text-accent"
          :data-testid="`capture-${id}-moving`"
        />
        <span
          v-else
          class="max-w-full truncate text-[0.6875rem] leading-tight text-content-muted"
          >{{ label }}</span
        >
        <span class="max-w-full truncate text-sm font-semibold leading-tight tabular-nums">
          {{ value }}
        </span>
      </button>
    </div>

    <div
      class="items-center"
      :class="
        isLandscape
          ? 'flex h-full max-h-96 flex-1 flex-col justify-evenly gap-1'
          : 'grid grid-cols-[1fr_auto_1fr] items-center justify-items-center pt-1'
      "
    >
      <button
        type="button"
        class="h-12 w-14 shrink-0 rounded-control border border-line-strong bg-surface-2 flex items-center justify-center text-content"
        :class="isLandscape ? 'order-3' : ''"
        :aria-label="$t('components.camera.settings')"
        :title="$t('components.camera.settings')"
        data-testid="capture-settings"
        @click="openSettings = true"
      >
        <Cog6ToothIcon class="h-5 w-5" />
      </button>

      <!-- Shutter: takes the picture, stops what runs -->
      <button
        type="button"
        class="relative h-12 w-12 shrink-0 rounded-full flex items-center justify-center active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 transition-all duration-150 ease-out"
        :class="[canStop ? 'bg-status-danger' : 'bg-surface-3', isLandscape ? 'order-2' : '']"
        :aria-label="shutterLabel"
        :title="shutterLabel"
        data-testid="capture-shutter"
        :data-haptic="canStop ? 'medium' : 'light'"
        :disabled="shutterDisabled"
        @click="handleCaptureClick"
      >
        <template v-if="canStop">
          <svg
            v-if="store.cameraInfo.IsExposing"
            class="absolute inset-0 w-full h-full"
            viewBox="0 0 36 36"
          >
            <path
              class="text-white/30 fill-none stroke-current stroke-[2.8]"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            />
            <path
              class="fill-none stroke-white stroke-[2.8]"
              :style="{ strokeDasharray: cameraStore.exposureProgress + ', 100' }"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            />
          </svg>
          <span class="z-10 flex flex-col items-center gap-0.5 text-white">
            <span class="h-3 w-3 rounded-xs bg-white"></span>
            <span
              v-if="store.cameraInfo.IsExposing"
              class="text-[0.6875rem] font-semibold leading-none tabular-nums"
            >
              {{ cameraStore.exposureCountdown }}s
            </span>
          </span>
        </template>
        <Spinner v-else-if="cameraStore.isLoadingImage" size="md" class="text-content" />
        <svg v-else class="w-full h-full" viewBox="8 8 56 56">
          <circle cx="36" cy="36" r="26" fill="none" stroke="#D1D5DB" stroke-width="3" />
          <circle cx="36" cy="36" r="21" fill="#DC2626" stroke="none" />
        </svg>
        <!-- The next tap starts a series -->
        <ArrowPathIcon
          v-if="showsSeries && !canStop && !cameraStore.isLoadingImage"
          class="absolute h-6 w-6 text-white"
          data-testid="capture-shutter-series"
        />
      </button>

      <!-- One picture after the other until stopped -->
      <button
        type="button"
        class="flex h-12 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-control border"
        :class="[toggleClass(showsSeries), isLandscape ? 'order-1' : '']"
        :aria-pressed="showsSeries"
        data-testid="capture-series"
        @click="setSeries(!showsSeries)"
      >
        <ArrowPathIcon class="h-5 w-5 shrink-0" />
        <span class="max-w-full truncate text-[0.6875rem] font-medium leading-tight tracking-tight">
          {{ $t('components.camera.capture.series') }}
        </span>
      </button>

      <p
        v-if="sequenceStore.sequenceRunning"
        class="text-center text-xs text-content-muted"
        :class="isLandscape ? 'order-4' : 'col-span-3 pt-1'"
      >
        {{ $t('components.rigChecks.sequenceRunning') }}
      </p>
    </div>

    <Modal :show="openSettings" @close="openSettings = false">
      <template #header>
        <h2 class="text-2xl font-semibold">{{ $t('components.camera.settings') }}</h2>
      </template>

      <template #body>
        <SettingsModal />
      </template>
    </Modal>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowPathIcon, Cog6ToothIcon } from '@heroicons/vue/24/outline';
import apiService from '@/services/apiService';
import { useCameraStore } from '@/store/cameraStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { apiStore } from '@/store/store';
import Modal from '@/components/helpers/Modal.vue';
import SettingsModal from '@/components/camera/SettingsModal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useControlsClearance } from '@/composables/useControlsClearance';
import { useOrientation } from '@/composables/useOrientation';

const props = defineProps({
  // From useCaptureSettings()
  capture: { type: Object, required: true },
});
// The value whose ruler or choices are open, '' for none
const active = defineModel('active', { type: String, default: '' });

const cameraStore = useCameraStore();
const settingsStore = useSettingsStore();
const sequenceStore = useSequenceStore();
const store = apiStore();
const { t } = useI18n();
const { isLandscape } = useOrientation();
const controls = ref(null);
useControlsClearance(controls, isLandscape);
const openSettings = ref(false);

const values = computed(() => {
  const { capture } = props;
  const list = [
    {
      id: 'exposure',
      label: t('components.camera.capture.time'),
      value: capture.exposure > 0 ? `${capture.exposure} s` : '–',
    },
    { id: 'gain', label: t('components.camera.gain'), value: capture.gain },
  ];
  if (capture.binnings.length > 1) {
    list.push({
      id: 'binning',
      label: t('components.camera.binning_mode'),
      value: capture.binning,
    });
  }
  if (capture.filters.length > 0) {
    list.push({
      id: 'filter',
      label: t('components.camera.tab_filter'),
      value: capture.filterName,
    });
  }
  return list;
});

// Not there yet: the shutter waits for these
const changing = computed(() => ({
  filter: props.capture.filterMoving,
  binning: props.capture.binningChanging,
}));

const toggleClass = (on) =>
  on ? 'border-accent bg-accent-action text-white' : 'border-line-strong bg-surface-2 text-content';

// --- Shutter ---
const showsSeries = computed(() => cameraStore.isLooping || cameraStore.seriesMode);
const canStop = computed(() => store.cameraInfo.IsExposing || cameraStore.isLooping);
const shutterDisabled = computed(
  () =>
    sequenceStore.sequenceRunning ||
    (!canStop.value &&
      (props.capture.filterMoving ||
        props.capture.binningChanging ||
        cameraStore.loading ||
        !(settingsStore.camera.exposureTime > 0)))
);
const shutterLabel = computed(() => {
  if (canStop.value) return t('components.camera.capture.stop');
  return t(`components.camera.capture.${cameraStore.seriesMode ? 'startSeries' : 'start'}`);
});

const handleCaptureClick = () => {
  if (canStop.value) {
    // Cleared first, so no further picture starts while the abort is on its way
    cameraStore.isLooping = false;
    if (store.cameraInfo.IsExposing) cameraStore.abortExposure(apiService);
    return;
  }
  cameraStore.isLooping = cameraStore.seriesMode;
  const { exposureTime, gain, solve } = props.capture.readForCapture();
  cameraStore.capturePhoto(apiService, exposureTime, gain, solve, {
    readSettings: props.capture.readForCapture,
  });
};

// Takes effect on a running capture too: it goes on as a series, or ends with this picture.
const setSeries = (series) => {
  cameraStore.seriesMode = series;
  cameraStore.isLooping = series && (cameraStore.isLooping || cameraStore.loading);
};
</script>
