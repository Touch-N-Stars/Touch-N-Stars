<template>
  <div class="container flex items-center justify-center">
    <div class="container max-w-md">
      <div v-if="!isConnected" class="text-content-muted">
        {{ $t('components.tppa.not_available') }}
      </div>
      <div v-else>
        <h5 class="text-xl text-center font-bold text-content mb-4">
          {{ $t('components.tppa.title') }}
        </h5>
        <div v-if="!store.cameraInfo.Connected">
          <p class="text-status-danger">{{ $t('components.tppa.camera_mount_required') }}</p>
        </div>
        <div v-else>
          <!-- What is about to happen, before the mount moves: ASIAIR users are used to it -->
          <div
            v-if="simpleModeActive && !tppaStore.isRunning && !movingToStart"
            class="mb-3 flex flex-col gap-1 text-sm text-content-muted"
          >
            <p>{{ $t('components.tppa.simpleIntroMove') }}</p>
            <p>{{ $t('components.tppa.simpleIntroAdjust') }}</p>
          </div>
          <div data-testid="tppa-actions" class="pb-2 flex justify-center gap-2">
            <QuickAccessButton
              v-if="!tppaStore.isRunning"
              :title="$t('components.tppa.settings.title')"
              @click="showSettings = true"
            >
              <Cog6ToothIcon class="w-6 h-6" />
            </QuickAccessButton>
            <QuickAccessButton
              v-if="tppaStore.isRunning"
              :title="$t('common.showImage')"
              @click="showImageModal = true"
            >
              <PhotoIcon class="w-6 h-6" />
            </QuickAccessButton>
            <MountButton
              v-if="store.mountInfo.Connected && tppaStore.settings.ManualMode"
              :isActive="showMount"
              @click="toggleMount"
            />
            <CurrentErrorModal />
            <ErrorCircle />
          </div>
          <div class="flex gap-2">
            <button
              class="tns-btn-primary"
              @click="startAlignment"
              :disabled="tppaStore.isRunning || movingToStart"
            >
              {{
                movingToStart
                  ? $t('components.tppa.movingToStart')
                  : tppaStore.isRunning
                    ? $t('components.tppa.running')
                    : $t('components.tppa.start_alignment')
              }}
            </button>
            <ButtonPause class="w-28" v-if="tppaStore.isRunning" />
            <!-- Stop stays available (it also clears a run the page did not see start), but only
                 looks urgent while something runs -->
            <button
              :class="tppaStore.isRunning || movingToStart ? 'tns-btn-danger' : 'tns-btn-secondary'"
              @click="stopAlignment"
            >
              {{ $t('components.tppa.stop_alignment') }}
            </button>
          </div>

          <!-- Why it does not get anywhere: the socket never says so itself -->
          <div
            v-if="problemText"
            role="alert"
            class="mt-3 p-3 bg-surface-2 border border-status-danger/50 rounded-card text-sm flex flex-col gap-2"
          >
            <p class="font-bold text-status-danger">{{ problemText.title }}</p>
            <p class="text-content">{{ problemText.body }}</p>
            <router-link
              v-if="problemText.link"
              :to="problemText.link"
              class="tns-btn-secondary"
              @click="emit('close')"
            >
              {{ problemText.linkText }}
            </router-link>
          </div>

          <!-- NINA stops tracking together with the alignment -->
          <div
            v-if="trackingOffAfterRun"
            class="mt-3 p-3 bg-surface-2 border border-status-warn/50 rounded-card text-sm flex flex-col gap-2"
          >
            <p class="text-content">{{ $t('components.tppa.trackingOffAfterStop') }}</p>
            <button class="tns-btn-secondary" :disabled="trackingBusy" @click="resumeTracking">
              {{ $t('components.tppa.resumeTracking') }}
            </button>
          </div>

          <p
            v-if="!tppaStore.isRunning || tppaStore.showTotalError"
            class="mt-3 text-xs text-content-muted"
          >
            {{ $t('components.tppa.goodEnoughHint') }}
          </p>
          <p
            v-if="simpleModeActive && tppaStore.isRunning && tppaStore.showTotalError"
            class="mt-1 text-xs text-content-muted"
          >
            {{ $t('components.tppa.adjustHint') }}
          </p>
          <p v-if="polarMarkedDone" class="mt-2 flex items-center gap-2 text-xs text-status-ok">
            <span class="tns-dot bg-status-ok"></span>
            {{ $t('components.tppa.markedDone') }}
          </p>
          <router-link
            v-if="simpleModeActive && !tppaStore.isRunning"
            to="/start"
            class="tns-btn-ghost w-full! mt-2"
          >
            {{ $t('components.simpleMode.backToNight') }}
          </router-link>
        </div>
        <div v-if="tppaStore.currentMessage" class="mt-10">
          <p
            v-if="!tppaStore.isRunning && tppaStore.showTotalError"
            class="mb-2 text-xs text-content-faint"
          >
            {{ $t('components.tppa.lastMeasurement') }}
          </p>
          <div class="space-y-4">
            <div class="flex space-x-4">
              <p class="w-52">
                <strong>{{ $t('components.tppa.altitude_error') }}</strong>
              </p>
              <p class="whitespace-nowrap">{{ tppaStore.showAltitudeError || '?' }}</p>
              <div v-if="tppaStore.showAltitudeError">
                <div
                  v-if="tppaStore.altitudeCorDirectionTop && !tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowUpIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.up') }}</p>
                </div>
                <div
                  v-if="!tppaStore.altitudeCorDirectionTop && !tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowDownIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.down') }}</p>
                </div>
                <div
                  v-if="!tppaStore.altitudeCorDirectionTop && tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowUpIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.up') }}</p>
                </div>
                <div
                  v-if="tppaStore.altitudeCorDirectionTop && tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowDownIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.down') }}</p>
                </div>
              </div>
            </div>
            <div class="flex space-x-4">
              <p class="w-52">
                <strong>{{ $t('components.tppa.azimuth_error') }}</strong>
              </p>
              <p class="whitespace-nowrap">{{ tppaStore.showAzimuthError || '?' }}</p>
              <div v-if="tppaStore.showAzimuthError">
                <div
                  v-if="tppaStore.azimuthCorDirectionLeft && !tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowLeftIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.west') }}</p>
                </div>
                <div
                  v-if="!tppaStore.azimuthCorDirectionLeft && !tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowRightIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.east') }}</p>
                </div>
                <div
                  v-if="!tppaStore.azimuthCorDirectionLeft && tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowRightIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.west') }}</p>
                </div>
                <div
                  v-if="tppaStore.azimuthCorDirectionLeft && tppaStore.isSouthernHemisphere"
                  class="flex flex-row space-x-2"
                >
                  <ArrowLeftIcon class="size-6 text-accent" />
                  <p>{{ $t('components.tppa.east') }}</p>
                </div>
              </div>
            </div>
            <div class="flex space-x-4">
              <p class="w-52">
                <strong>{{ $t('components.tppa.total_error') }}</strong>
              </p>
              <p class="whitespace-nowrap">{{ tppaStore.showTotalError || '?' }}</p>
              <!-- Smiley Display -->
              <span v-if="tppaStore.showTotalError">
                <span v-if="tppaStore.isWithinTolerance">
                  <!-- Happy SVG -->
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    class="h-6 w-6 text-status-ok"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M12 23.25C18.2132 23.25 23.25 18.2132 23.25 12C23.25 5.7868 18.2132 0.75 12 0.75C5.7868 0.75 0.75 5.7868 0.75 12C0.75 18.2132 5.7868 23.25 12 23.25Z"
                      stroke="#71717A"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                    <path
                      d="M11.9982 18.7542C13.2563 18.7542 14.4893 18.4027 15.5583 17.7394C16.6202 17.0804 17.4782 16.1399 18.0371 15.0224L5.94824 15C6.50681 16.1273 7.3692 17.076 8.43818 17.7394C9.50715 18.4027 10.7402 18.7542 11.9982 18.7542Z"
                      stroke="#71717A"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                    <path
                      d="M18.75 10.5005C18.595 10.0617 18.3077 9.68178 17.9278 9.41305C17.5478 9.14432 17.0939 9.00001 16.6285 9.00001C16.1631 9.00001 15.7092 9.14432 15.3292 9.41305C14.9572 9.67617 14.6741 10.0459 14.5169 10.4731"
                      stroke="#71717A"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                    <path
                      d="M5.25004 10.5005C5.40506 10.0617 5.69233 9.68178 6.07228 9.41305C6.45223 9.14432 6.90616 9.00001 7.37154 9.00001C7.83692 9.00001 8.29085 9.14432 8.6708 9.41305C9.04416 9.67713 9.32804 10.0486 9.48486 10.4778"
                      stroke="#71717A"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                </span>
                <span v-else>
                  <!-- Sad SVG -->
                  <svg
                    viewBox="0 0 256 256"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="10"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class="h-6 w-6 text-status-danger"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <circle cx="128" cy="128" r="100" stroke="currentColor" />
                    <path d="M160 160c-10-10-20-15-32-15s-22 5-32 15" stroke="currentColor" />
                    <path d="M96 96h0" stroke="currentColor" />
                    <path d="M160 96h0" stroke="currentColor" />
                  </svg>
                </span>
              </span>
            </div>
          </div>
        </div>

        <!-- Warning banners -->
        <div
          v-if="tppaStore.initialErrorHuge"
          class="mt-4 p-3 bg-surface-2 border border-status-danger/50 rounded-card text-content text-sm"
        >
          <p class="font-bold text-status-danger">{{ $t('components.tppa.warn_huge_title') }}</p>
          <p>{{ $t('components.tppa.warn_huge_body') }}</p>
        </div>
        <div
          v-else-if="tppaStore.initialErrorLarge"
          class="mt-4 p-3 bg-surface-2 border border-status-warn/50 rounded-card text-content text-sm"
        >
          <p class="font-bold text-status-warn">{{ $t('components.tppa.warn_large_title') }}</p>
          <p>{{ $t('components.tppa.warn_large_body') }}</p>
        </div>
        <div
          v-if="tppaStore.declinationSpreadLarge"
          class="mt-2 p-3 bg-surface-2 border border-status-warn/50 rounded-card text-content text-sm"
        >
          <p class="font-bold text-status-warn">
            {{ $t('components.tppa.warn_dec_spread_title') }}
          </p>
          <p>
            {{
              $t('components.tppa.warn_dec_spread_body', {
                arcsec: tppaStore.declinationSpreadArcsec.toFixed(2),
              })
            }}
          </p>
        </div>
        <div
          v-if="tppaStore.nearEastWest"
          class="mt-2 p-3 bg-surface-2 border border-status-warn/50 rounded-card text-content text-sm"
        >
          <p class="font-bold text-status-warn">
            {{
              $t('components.tppa.warn_east_west_title', {
                deg:
                  tppaStore.distanceToEastWest !== null
                    ? tppaStore.distanceToEastWest.toFixed(1)
                    : '?',
              })
            }}
          </p>
          <p>{{ $t('components.tppa.warn_east_west_body') }}</p>
        </div>
      </div>
    </div>
  </div>
  <TppaLastStatus class="bg-surface-1/80 p-5 m-5" />
  <div></div>

  <!-- Settings Modal -->
  <Modal :show="showSettings" zIndex="z-dialog" @close="showSettings = false">
    <template #header>
      <h2 class="text-xl font-bold">{{ $t('components.tppa.settings.title') }}</h2>
    </template>
    <template #body>
      <PinsTppaSettings v-if="store.isPINS" />
      <TppaSettings v-else />
    </template>
  </Modal>

  <!-- Image Modal -->
  <ImageModal
    :showModal="showImageModal"
    :imageData="imageStore.imageData"
    :isLoading="false"
    @close="showImageModal = false"
  />

  <!-- Mount Modal -->
  <ModalTransparent
    :show="showMount"
    zIndex="z-dialog"
    @close="showMount = false"
    modal-id="tppa-mount"
  >
    <template #header>
      <div class="flex items-center justify-between w-full">
        <h2 class="text-1xl font-semibold">{{ $t('components.mount.title') }}</h2>
        <div class="flex items-center gap-2 text-content-muted">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke-width="1.5"
            stroke="currentColor"
            class="w-4 h-4"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M8.25 15L12 18.75 15.75 15m-7.5-6L12 5.25 15.75 9"
            />
          </svg>
          <span class="text-xs">{{ $t('common.drag') }}</span>
        </div>
      </div>
    </template>
    <template #body>
      <moveAxis />
    </template>
  </ModalTransparent>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
const { t } = useI18n();
const emit = defineEmits(['close']);
import { tppa as websocketService } from '@/services/rig/rigConnections';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  PhotoIcon,
} from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useTppaStore } from '@/store/tppaStore';
import { useImagetStore } from '@/store/imageStore';
import TppaLastStatus from '@/components/tppa/TppaLastStatus.vue';
import CurrentErrorModal from '@/components/tppa/CurrentErrorModal.vue';
import ButtonPause from '@/components/tppa/ButtonPause.vue';
import ErrorCircle from '@/components/tppa/ErrorCircle.vue';
import TppaSettings from './TppaSettings.vue';
import PinsTppaSettings from './PinsTppaSettings.vue';
import Modal from '../helpers/Modal.vue';
import ModalTransparent from '@/components/helpers/ModalTransparent.vue';
import ImageModal from '@/components/helpers/imageModal.vue';
import MountButton from '@/components/helpers/quickAccessButtons/MountButton.vue';
import QuickAccessButton from '@/components/helpers/QuickAccessButton.vue';
import moveAxis from '@/components/mount/moveAxis.vue';
import { Cog6ToothIcon } from '@heroicons/vue/24/outline';
import { timeSync } from '@/utils/timeSync';
import { buildTppaStartMessage, slewToTppaStart, unparkMountForTppa } from '@/utils/tppaStart';
import apiService from '@/services/apiService';
import { useLogStore } from '@/store/logStore';
import { useAstapDatabases } from '@/composables/useAstapDatabases';
import { useKeepAwakeWhile } from '@/composables/useKeepAwake';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { hasProfileLocation } from '@/utils/location';
import { newestLogTime } from '@/utils/plateSolveLog';
import { tppaStartBlocker, tppaValidationError } from '@/utils/tppaProblems';
import { useToastStore } from '@/store/toastStore';
import { useSettingsStore } from '@/store/settingsStore';
import { nightKey } from '@/utils/simpleMode';

const tppaStore = useTppaStore();
// Both hands are at the mount's adjustment screws while the error is read off the screen
useKeepAwakeWhile(() => tppaStore.isRunning);
const store = apiStore();
const imageStore = useImagetStore();
const logStore = useLogStore();
const astap = useAstapDatabases();
const { active: simpleModeActive } = useSimpleMode();
const toastStore = useToastStore();
const settingsStore = useSettingsStore();
// Set when stopping under the tolerance marked the night's polar alignment step as done
const polarMarkedDone = ref(false);
const startStop = ref(false);
// The app slews to the start position before TPPA runs, see slewToTppaStart().
const movingToStart = ref(false);
let startCancelled = false;
const isConnected = ref(false);
const showSettings = ref(false);
const showImageModal = ref(false);
const showMount = ref(false);
let lastMessageTimeout = null;

function toggleMount() {
  showMount.value = !showMount.value;
}

// Tolerance in arc minutes
const tolerance = 1;

// Convert arc minutes to degrees
const toleranceInDegrees = tolerance / 60;

tppaStore.isWithinTolerance = computed(() => {
  if (!tppaStore.showTotalError) return false;

  // Extract the numerical value from the DMS string
  const totalErrorDMS = tppaStore.showTotalError;
  const totalErrorValue = convertDMSToDecimal(totalErrorDMS);

  // Check if the numerical value is within the tolerance
  return Math.abs(totalErrorValue) <= toleranceInDegrees;
});

function decimalToDMS(value) {
  const isNegative = value < 0;
  const absValue = Math.abs(value);

  let degrees = Math.floor(absValue);
  let minutesDecimal = (absValue - degrees) * 60;
  let minutes = Math.floor(minutesDecimal);
  let seconds = Math.round((minutesDecimal - minutes) * 60);

  if (seconds === 60) {
    seconds = 0;
    minutes++;
  }

  if (minutes === 60) {
    minutes = 0;
    degrees++;
  }

  const degreesStr = degrees.toString().padStart(2, '0');
  const minutesStr = minutes.toString().padStart(2, '0');
  const secondsStr = seconds.toString().padStart(2, '0');

  const sign = isNegative ? '-' : '';
  return `${sign}${degreesStr}° ${minutesStr}' ${secondsStr}''`;
}

//function to conver DMS to Decimal
function convertDMSToDecimal(dms) {
  // Remove degree, minute, and second symbols, and split the string
  const parts = dms.replace(/[°'"]/g, '').split(' ');

  const degrees = parseInt(parts[0]);
  const minutes = parseInt(parts[1]);
  const seconds = parseFloat(parts[2]);

  let decimal = degrees + minutes / 60 + seconds / 3600;

  return decimal;
}

function getCurrentTime() {
  const now = new Date(timeSync.getServerTime());
  return now.toLocaleTimeString();
}

function formatMessage(message) {
  if (typeof message.Error === 'string' && message.Error !== '') {
    return message.Error;
  }

  if (message.Response) {
    if (typeof message.Response === 'string') {
      if (message.Response === 'started procedure') {
        console.log('Start TPPA');
        return message.Response;
      }
      startStop.value = false;
      return message.Response;
    } else if (typeof message.Response === 'object') {
      startStop.value = false;
      const { AzimuthError, AltitudeError, TotalError } = message.Response;

      if (AzimuthError !== undefined && AltitudeError !== undefined && TotalError !== undefined) {
        const azimuthErrorDMS = decimalToDMS(AzimuthError);
        const altitudeErrorDMS = decimalToDMS(AltitudeError);
        const totalErrorDMS = decimalToDMS(TotalError);
        tppaStore.totalErrorDeg = TotalError;
        tppaStore.AzimuthErrorDeg = AltitudeError;
        tppaStore.AltitudeErrorDEG = AzimuthError;

        tppaStore.showAzimuthError = azimuthErrorDMS;
        tppaStore.showAltitudeError = altitudeErrorDMS;
        tppaStore.showTotalError = totalErrorDMS;

        tppaStore.azimuthCorDirectionLeft = AzimuthError > 0 ? true : false;
        tppaStore.altitudeCorDirectionTop = AltitudeError < 0 ? true : false;
        // Check if in southern hemisphere
        tppaStore.isSouthernHemisphere = store.profileInfo?.AstrometrySettings?.Latitude < 0;
        if (tppaStore.isSouthernHemisphere) {
          console.log('isSouthernHemisphere');
        }

        tppaStore.initialErrorLarge = message.Response.InitialErrorLarge ?? false;
        tppaStore.initialErrorHuge = message.Response.InitialErrorHuge ?? false;
        tppaStore.declinationSpreadLarge = message.Response.DeclinationSpreadLarge ?? false;
        tppaStore.declinationSpreadArcsec = message.Response.DeclinationSpreadArcsec ?? 0;
        tppaStore.nearEastWest = message.Response.NearEastWest ?? false;
        tppaStore.distanceToEastWest = message.Response.DistanceToEastWest ?? null;
      } else {
        return t('components.tppa.error_values_missing');
      }
    } else {
      return t('components.tppa.unknown_response_format');
    }
  } else {
    return JSON.stringify(message, null, 2);
  }
}

// --- Problems ------------------------------------------------------------------------------
// Newest log time (host clock) when the alignment was started; log lines after it belong to it.
let startLogTime = null;

function clearProblems() {
  tppaStore.problem = null;
}

const problemText = computed(() => {
  const problem = tppaStore.problem;
  const settingsLink = (tab) => ({ path: '/settings', query: { tab } });
  if (problem?.key === 'noLocation') {
    return {
      title: t('components.tppa.problem.cannotStart'),
      body: t('components.tppa.problem.noLocation'),
      link: settingsLink('connection'),
      linkText: t('components.simpleMode.setupChecks.locationAction'),
    };
  }
  if (problem?.key === 'noDatabase') {
    return {
      title: t('components.tppa.problem.cannotStart'),
      body: t('components.tppa.problem.noDatabase'),
      link: settingsLink('plateSolver'),
      linkText: t('components.simpleMode.setupChecks.databaseAction'),
    };
  }
  if (problem?.key === 'validation') {
    return {
      title: t('components.tppa.problem.refused'),
      body: problem.detail,
    };
  }
  if (problem?.key === 'startSlewFailed') {
    return {
      title: t('components.tppa.problem.cannotStart'),
      body: t('components.tppa.problem.startSlewFailed'),
    };
  }
  if (problem?.key === 'notSent') {
    return {
      title: t('components.tppa.problem.cannotStart'),
      body: t('components.tppa.problem.notSent'),
    };
  }
  return null;
});

// NINA refuses a start it cannot run (no location) only in its log; without this the page
// showed "running" for half a minute and then silently nothing.
watch(
  () => logStore.LogsInfo.logs,
  (logs) => {
    if (startLogTime === null || !tppaStore.isRunning) return;
    const reason = tppaValidationError(logs, startLogTime + 1);
    if (!reason) return;
    tppaStore.problem = { key: 'validation', detail: reason };
    tppaStore.setRunning(false);
    startStop.value = false;
    startLogTime = null;
  }
);

// --- Tracking after the alignment -------------------------------------------------------------
const trackingBusy = ref(false);
const trackingOffAfterRun = computed(
  () =>
    tppaStore.stoppedAfterRun &&
    !tppaStore.isRunning &&
    store.mountInfo.Connected &&
    !store.mountIsParked &&
    !store.mountInfo.TrackingEnabled
);
async function resumeTracking() {
  trackingBusy.value = true;
  try {
    await apiService.setTrackingMode(0); // 0 = sidereal
  } finally {
    trackingBusy.value = false;
  }
}

async function startAlignment() {
  // The mount is about to move on its own: in the simple mode say so first.
  if (simpleModeActive.value) {
    const confirmed = await toastStore.showConfirmation(
      t('components.tppa.confirmStartTitle'),
      t('components.tppa.confirmStartMessage'),
      t('components.tppa.start_alignment'),
      t('common.cancel')
    );
    if (!confirmed) return;
  }
  polarMarkedDone.value = false;
  tppaStore.isPause = false;
  tppaStore.stoppedAfterRun = false;
  resetErrors();
  clearProblems();

  const blocker = tppaStartBlocker({
    hasLocation: hasProfileLocation(store.profileInfo),
    databaseMissing: astap.missing.value,
  });
  if (blocker) {
    tppaStore.problem = { key: blocker };
    return;
  }

  await unparkMountForTppa(store);

  let startSettings = tppaStore.settings;
  startCancelled = false;
  movingToStart.value = true;
  try {
    startSettings = await slewToTppaStart(tppaStore.settings, store);
  } catch (error) {
    console.error('Slew to the TPPA start position failed:', error);
    if (!startCancelled) tppaStore.problem = { key: 'startSlewFailed' };
    return;
  } finally {
    movingToStart.value = false;
  }
  if (startCancelled) return;

  // A start sent into a closed socket was lost without a word (seen right after a stop: the
  // page showed "running" and NINA never heard of it). Dial first, and only report "running"
  // when the message actually went out.
  if (!websocketService.isOpen()) {
    try {
      await websocketService.connect();
    } catch (error) {
      console.warn('TPPA socket could not be opened:', error);
    }
  }

  const message = buildTppaStartMessage(startSettings, store);
  console.log('Sending TPPA start message:', message);
  startLogTime = newestLogTime(logStore.LogsInfo.logs);
  if (!websocketService.sendMessage(JSON.stringify(message))) {
    tppaStore.problem = { key: 'notSent' };
    return;
  }

  // Set running state immediately
  tppaStore.setRunning(true);
  startStop.value = true;
}

function resetErrors() {
  tppaStore.showAzimuthError = '';
  tppaStore.showAltitudeError = '';
  tppaStore.showTotalError = '';
  tppaStore.azimuthCorDirectionLeft = false;
  tppaStore.altitudeCorDirectionTop = false;
  tppaStore.initialErrorLarge = false;
  tppaStore.initialErrorHuge = false;
  tppaStore.declinationSpreadLarge = false;
  tppaStore.declinationSpreadArcsec = 0;
  tppaStore.nearEastWest = false;
  tppaStore.distanceToEastWest = null;
}

function stopAlignment() {
  if (movingToStart.value) {
    // TPPA has not been told anything yet: stop the app's own slew and do not start.
    startCancelled = true;
    apiService.slewStop().catch((error) => console.error('Stopping the slew failed:', error));
  }
  console.log("Sending 'stop-alignment' to the server");
  if (tppaStore.isRunning) tppaStore.stoppedAfterRun = true;
  // Stopping under the tolerance is how the alignment ends: the simple mode's step is done.
  if (simpleModeActive.value && tppaStore.isWithinTolerance) {
    settingsStore.setSimpleModeStepMark(nightKey(), 'polar', 'done');
    polarMarkedDone.value = true;
  }
  clearProblems();
  //websocketService.sendMessage('stop-alignment');
  websocketService.sendMessage(
    JSON.stringify({
      Action: 'stop-alignment',
    })
  );
  // Close the dialog when stop is clicked
  emit('close');
}

// Re-sync the TPPA status from the backend whenever the connection comes back
// (e.g. after an instance switch) while this view is open. Settings themselves
// are loaded centrally by settingsStore.loadAllBackendSettings() on the same
// reachability edge - not reloaded here.
watch(
  () => store.isBackendReachable,
  (reachable) => {
    if (reachable) {
      tppaStore.fetchInfo();
    }
  }
);

// Persist settings changes to the backend so every client connected to this
// rig sees the same filter/gain/exposure. Debounced like the other profile
// writers (e.g. setSlewRate.vue), and gated on settingsReady so the initial
// load from loadTppaSettings() doesn't write straight back out.
let saveSettingsDebounce;
watch(
  () => tppaStore.settings,
  () => {
    if (!tppaStore.settingsReady) return;
    clearTimeout(saveSettingsDebounce);
    saveSettingsDebounce = setTimeout(() => tppaStore.saveSettings(), 600);
  },
  { deep: true }
);

onMounted(() => {
  // Settings normally arrive with loadAllBackendSettings() when the connection
  // comes up. If that attempt failed the store is still on its defaults and
  // saving is disabled - retry here so opening the page recovers it.
  if (!tppaStore.settingsReady) {
    tppaStore.loadTppaSettings();
  }

  // Load the real TPPA status from the backend on open (an alignment may have
  // been started before mount or on another client).
  tppaStore.fetchInfo();
  // Whether a star database is there decides if a start can work at all.
  if (store.isPINS) astap.refresh().catch(() => {});

  // Check initial states if there's already a current message
  if (tppaStore.currentMessage?.message?.Response?.Status) {
    const status = tppaStore.currentMessage.message.Response.Status;
    tppaStore.isPause = status === 'Paused';
    // Set running state based on message - if we have status messages, TPPA is likely running
    tppaStore.setRunning(status !== 'stopped procedure' && status !== '');
  }

  websocketService.setStatusCallback((status) => {
    console.log('status updated tppa ws:', status);
    isConnected.value = status === 'connected';
    tppaStore.isConnected = isConnected.value;
    // Reconnecting is owned entirely by the websocket service; a second
    // reconnect loop here would race the service's own timer.
  });

  websocketService.setMessageCallback((message) => {
    //console.log('New message received:', message);
    const newMessage = {
      message: message,
      time: getCurrentTime(),
    };

    // Create new object to force reactivity
    tppaStore.currentMessage = JSON.parse(JSON.stringify(newMessage));

    // Update running state based on message
    // The last measurement stays on screen after a stop: it is the result the user worked
    // towards. A new start clears it.
    if (message.Response === 'stopped procedure') {
      tppaStore.setRunning(false);
      startStop.value = false;
    } else if (message.Response) {
      // Any other response means TPPA is running
      tppaStore.setRunning(true);
      startStop.value = true;
    }

    // Update pause state based on WebSocket message status FIRST
    if (message.Response && message.Response.Status) {
      tppaStore.isPause = message.Response.Status === 'Paused';
    }

    // Only set timeout if not paused - when paused, no messages come for longer periods
    if (message.Response && !websocketService.tellsEnd) {
      if (!tppaStore.isPause) {
        // Reset timeout for stop detection - if no message for 30 seconds, assume stopped
        if (lastMessageTimeout) {
          clearTimeout(lastMessageTimeout);
        }
        lastMessageTimeout = setTimeout(() => {
          console.log('No WebSocket messages for 30 seconds - assuming TPPA stopped');
          tppaStore.setRunning(false);
          startStop.value = false;
        }, 30000);
      } else {
        // Clear timeout when paused
        if (lastMessageTimeout) {
          clearTimeout(lastMessageTimeout);
        }
      }
    }

    formatMessage(message);
  });

  if (websocketService.isOpen()) {
    isConnected.value = true;
    tppaStore.isConnected = true;
  } else {
    websocketService.connect();
  }
});

onBeforeUnmount(() => {
  if (lastMessageTimeout) {
    clearTimeout(lastMessageTimeout);
  }
  websocketService.setStatusCallback(null);
  websocketService.setMessageCallback(null);
});
</script>

<style scoped></style>
