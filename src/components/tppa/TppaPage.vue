<template>
  <!-- Its own width decides, not the one of the screen: it also opens inside the NINA dialog -->
  <div class="@container flex w-full flex-1 flex-col">
    <p v-if="!isConnected" class="text-center text-content-muted">
      {{ $t('components.tppa.not_available') }}
    </p>
    <div
      v-else
      class="mx-auto grid w-full max-w-md flex-1 gap-3"
      :class="
        phase === 'adjusting'
          ? 'grid-rows-[auto_auto_1fr] @xl:max-w-none @xl:grid-cols-2 @xl:grid-rows-[auto_1fr] @xl:gap-x-5'
          : 'grid-rows-[auto_1fr] @xl:max-w-2xl'
      "
    >
      <div
        class="flex min-h-9 items-center justify-between gap-3"
        :class="{ '@xl:col-start-2': phase === 'adjusting' }"
      >
        <h1 class="text-xl font-bold text-content">
          {{ $t('components.simpleMode.steps.polar.title') }}
        </h1>
        <p
          v-if="phase === 'adjusting'"
          class="flex shrink-0 items-center gap-2 text-sm tabular-nums text-content-muted"
          data-testid="tppa-age"
        >
          <span
            class="tns-dot"
            :class="tppaStore.isPause || age > 15 ? 'bg-status-warn' : 'bg-status-ok'"
          ></span>
          {{
            tppaStore.isPause
              ? $t('components.tppa.paused')
              : $t('components.tppa.age', { seconds: age })
          }}
        </p>
        <!-- A phone held sideways has no room for it below -->
        <button
          v-else-if="canMove"
          type="button"
          class="tns-btn-secondary hidden w-auto! short:inline-flex"
          @click="showMount = true"
        >
          {{ $t('components.tppa.manual.moveMount') }}
        </button>
      </div>

      <!-- The target is as large as it can be without pushing the numbers off the screen -->
      <div
        v-if="phase === 'adjusting'"
        class="w-full self-center @xl:col-start-1 @xl:row-span-2 @xl:row-start-1 @xl:self-start justify-self-center min-w-32 @xl:max-w-[min(100%,calc(100dvh-10rem))] short:max-w-[min(100%,calc(100dvh-6rem))]!"
        :class="
          inDialog ? 'max-w-[min(100%,calc(100dvh-42rem))]' : 'max-w-[min(100%,calc(100dvh-33rem))]'
        "
      >
        <TppaTarget
          :measurement="tppaStore.measurement"
          :trail="tppaStore.trail"
          :southern="tppaStore.isSouthernHemisphere"
          :good="isGood"
        />
      </div>

      <div
        class="flex min-w-0 flex-col gap-3"
        :class="{ '@xl:col-start-2': phase === 'adjusting' }"
      >
        <div v-if="!store.cameraInfo.Connected" class="flex flex-col gap-3">
          <p class="text-center text-status-danger">
            {{ $t('components.tppa.camera_mount_required') }}
          </p>
          <ConnectDevice device="camera" />
        </div>
        <template v-else>
          <!-- Why it does not get anywhere: the socket never says so itself -->
          <div
            v-if="problemText"
            role="alert"
            class="p-3 bg-surface-2 border border-status-danger/50 rounded-card text-sm flex flex-col gap-2"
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

          <TppaMeasuring
            v-if="phase === 'measuring'"
            :manual="manual"
            :movingToStart="tppaStore.isStarting"
            :canMove="canMove"
            @mount="showMount = true"
          />
          <TppaReadout v-else-if="phase === 'adjusting'" />
          <TppaResult v-else-if="phase === 'result'" :result="tppaStore.result" />
          <TppaIntro v-else :manual="manual" @settings="showSettings = true" />

          <p v-if="polarMarkedDone" class="flex items-center gap-2 text-sm text-status-ok">
            <span class="tns-dot bg-status-ok"></span>
            {{ $t('components.tppa.markedDone') }}
          </p>

          <!-- NINA stops tracking together with the alignment -->
          <div
            v-if="trackingOffAfterRun"
            class="p-3 bg-surface-2 border border-status-warn/50 rounded-card text-sm flex flex-col gap-2"
          >
            <p class="text-content">{{ $t('components.tppa.trackingOffAfterStop') }}</p>
            <button class="tns-btn-secondary" :disabled="trackingBusy" @click="resumeTracking">
              {{ $t('components.tppa.resumeTracking') }}
            </button>
          </div>

          <TppaWarnings v-if="phase === 'adjusting' || phase === 'result'" />

          <!-- The picture the values come from -->
          <button
            v-if="tppaStore.isRunning && imageStore.imageData"
            type="button"
            class="block w-full overflow-hidden rounded-card border border-line"
            :aria-label="$t('common.showImage')"
            @click="showImageModal = true"
          >
            <img :src="imageStore.imageData" alt="" class="max-h-72 w-full object-cover" />
          </button>

          <div
            class="mt-auto flex gap-2"
            :class="
              inDialog
                ? 'sticky bottom-0 z-10 bg-surface-1 py-2'
                : 'tns-action-bar border-t-0! bg-ground!'
            "
            data-testid="tppa-actions"
          >
            <button v-if="phase === 'idle'" class="tns-btn-primary" @click="startAlignment">
              {{ $t('components.tppa.start_alignment') }}
            </button>
            <template v-else-if="phase === 'result'">
              <button
                :class="isGood ? 'tns-btn-secondary' : 'tns-btn-primary'"
                @click="startAlignment"
              >
                {{ $t('components.tppa.result.again') }}
              </button>
              <router-link
                v-if="simpleModeActive"
                to="/start"
                :class="isGood ? 'tns-btn-primary' : 'tns-btn-secondary'"
                @click="closeResult"
              >
                {{ $t('components.simpleMode.backToNight') }}
              </router-link>
              <button
                v-else
                :class="isGood ? 'tns-btn-primary' : 'tns-btn-secondary'"
                @click="closeResult"
              >
                {{ $t('common.close') }}
              </button>
            </template>
            <template v-else>
              <ButtonPause v-if="!tppaStore.isStarting" />
              <button
                :class="phase === 'adjusting' && isGood ? 'tns-btn-primary' : 'tns-btn-danger'"
                @click="stopAlignment"
              >
                {{ stopText }}
              </button>
            </template>
          </div>
        </template>
      </div>
    </div>
  </div>

  <!-- Settings Modal -->
  <Modal :show="showSettings" zIndex="z-dialog" @close="showSettings = false">
    <template #header>
      <h2 class="text-xl font-bold">{{ $t('components.tppa.settings.title') }}</h2>
    </template>
    <template #body>
      <TppaSettings />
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

<script>
import { tppa as websocketService } from '@/services/rig/rigConnections';
import { useTppaStore } from '@/store/tppaStore';

const onTppaMessage = (message) => useTppaStore().handleMessage(message);
// The listeners are a set, so this may be called again
const listenToTppa = () => websocketService.addMessageListener(onTppaMessage, { replay: true });
</script>

<script setup>
import ConnectDevice from '@/components/equipment/ConnectDevice.vue';
import { ref, onMounted, onBeforeUnmount, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { useImagetStore } from '@/store/imageStore';
import TppaReadout from '@/components/tppa/TppaReadout.vue';
import ButtonPause from '@/components/tppa/ButtonPause.vue';
import TppaIntro from '@/components/tppa/TppaIntro.vue';
import TppaMeasuring from '@/components/tppa/TppaMeasuring.vue';
import TppaResult from '@/components/tppa/TppaResult.vue';
import TppaTarget from '@/components/tppa/TppaTarget.vue';
import TppaWarnings from '@/components/tppa/TppaWarnings.vue';
import TppaSettings from './TppaSettings.vue';
import Modal from '../helpers/Modal.vue';
import ModalTransparent from '@/components/helpers/ModalTransparent.vue';
import ImageModal from '@/components/helpers/imageModal.vue';
import moveAxis from '@/components/mount/moveAxis.vue';
import { timeSync } from '@/utils/timeSync';
import {
  buildTppaStartMessage,
  loadTppaOptions,
  slewToTppaStart,
  unparkMountForTppa,
} from '@/utils/tppaStart';
import apiService from '@/services/apiService';
import { useLogStore } from '@/store/logStore';
import { useAstapDatabases } from '@/composables/useAstapDatabases';
import { usePolling } from '@/composables/usePolling';
import { useKeepAwakeWhile } from '@/composables/useKeepAwake';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { hasProfileLocation } from '@/utils/location';
import { isGoodError } from '@/utils/tppaReadout';
import { newestLogTime } from '@/utils/plateSolveLog';
import { tppaStartBlocker, tppaValidationError } from '@/utils/tppaProblems';
import { useToastStore } from '@/store/toastStore';
import { useSettingsStore } from '@/store/settingsStore';
import { nightKey } from '@/utils/simpleMode';

const { t } = useI18n();
defineProps({
  // Inside N.I.N.A.'s window, which scrolls by itself
  inDialog: { type: Boolean, default: false },
});
const emit = defineEmits(['close']);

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
const isConnected = ref(false);
const showSettings = ref(false);
const showImageModal = ref(false);
const showMount = ref(false);

const phase = computed(() => tppaStore.phase);
const canManual = computed(() =>
  store.checkVersionNewerOrEqual(store.currentApiVersion, '2.2.10.0')
);
// As buildTppaStartMessage() decides it: without a mount it only goes by hand
const manual = computed(
  () => canManual.value && (tppaStore.settings.ManualMode || !store.mountInfo.Connected)
);
const isGood = computed(() => {
  const errors = tppaStore.measurement ?? tppaStore.result;
  return Boolean(errors) && isGoodError(errors.totalDeg);
});
// By hand with a mount connected: its motor may do the turning
const canMove = computed(
  () =>
    phase.value === 'measuring' && store.mountInfo.Connected && tppaStore.run?.step === 'turnAxis'
);
const stopText = computed(() => {
  if (phase.value === 'measuring') return t('common.cancel');
  return t(isGood.value ? 'components.tppa.finish' : 'components.tppa.end');
});

// How old the numbers are: after turning a knob one waits for the next ones
const now = ref(timeSync.getServerTime());
usePolling(() => {
  now.value = timeSync.getServerTime();
}, 1000);
const age = computed(() =>
  Math.max(0, Math.round((now.value - (tppaStore.measurement?.at ?? now.value)) / 1000))
);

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
      link: settingsLink('location'),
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
  if (problem?.key === 'notStopped') {
    return {
      title: t('components.tppa.problem.notStoppedTitle'),
      body: t('components.tppa.problem.notStopped'),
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
    tppaStore.clearRun();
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

// A message sent into a closed socket is lost without a word (seen right after a stop: the page
// showed "running" and NINA never heard of the start). Dial first, and say whether it went out.
async function sendToTppa(message, isCancelled = () => false) {
  if (!websocketService.isOpen()) {
    try {
      await websocketService.connect();
    } catch (error) {
      console.warn('TPPA socket could not be opened:', error);
    }
  }
  if (isCancelled()) return false;
  return websocketService.sendMessage(JSON.stringify(message));
}

async function startAlignment() {
  if (tppaStore.isStarting) return;
  // The mount is about to move on its own: in the simple mode say so first.
  if (simpleModeActive.value && !manual.value) {
    const confirmed = await toastStore.showConfirmation(
      t('components.tppa.confirmStartTitle'),
      t('components.tppa.confirmStartMessage'),
      t('components.tppa.start_alignment'),
      t('common.cancel')
    );
    if (!confirmed || tppaStore.isStarting) return;
  }
  polarMarkedDone.value = false;
  tppaStore.clearRun();
  tppaStore.stoppedAfterRun = false;
  clearProblems();

  const blocker = tppaStartBlocker({
    hasLocation: hasProfileLocation(store.profileInfo),
    databaseMissing: astap.missing.value,
  });
  if (blocker) {
    tppaStore.problem = { key: blocker };
    return;
  }

  const start = tppaStore.openStart();
  try {
    await prepareAndStart(start.isCancelled);
  } finally {
    start.finish();
  }
}

// A stop may come during every wait in here, and nothing may be sent to the mount after it
async function prepareAndStart(isCancelled) {
  await unparkMountForTppa(store);

  let startSettings;
  try {
    startSettings = await slewToTppaStart(tppaStore.settings, store, { isCancelled });
  } catch (error) {
    console.error('Slew to the TPPA start position failed:', error);
    if (!isCancelled()) tppaStore.problem = { key: 'startSlewFailed' };
    return;
  }
  if (isCancelled()) return;

  const options = store.isPINS ? await loadTppaOptions() : null;
  if (isCancelled()) return;
  const message = buildTppaStartMessage(startSettings, store, options);
  console.log('Sending TPPA start message:', message);
  startLogTime = newestLogTime(logStore.LogsInfo.logs);
  const sent = await sendToTppa(message, isCancelled);
  if (isCancelled()) return;
  if (!sent) {
    tppaStore.problem = { key: 'notSent' };
    return;
  }

  tppaStore.beginRun(message.AlignmentTolerance);
}

function closeResult() {
  tppaStore.result = null;
  polarMarkedDone.value = false;
  emit('close');
}

function markPolarDone() {
  settingsStore.setSimpleModeStepMark(nightKey(), 'polar', 'done');
  polarMarkedDone.value = true;
}

// The stop did not get through, but now it is over
watch(
  () => tppaStore.isRunning,
  (isRunning) => {
    if (!isRunning && tppaStore.problem?.key === 'notStopped') clearProblems();
  }
);

// TPPA ended by itself, maybe while the page was closed
watch(
  () => tppaStore.result?.finishedBelow,
  (finishedBelow) => {
    if (finishedBelow && isGood.value && simpleModeActive.value) markPolarDone();
  },
  { immediate: true }
);

async function stopAlignment() {
  const running = !tppaStore.isStarting;
  if (!running) {
    // TPPA has not been told anything yet: stop the app's own slew and do not start.
    tppaStore.cancelStart();
    apiService.slewStop().catch((error) => console.error('Stopping the slew failed:', error));
  }
  console.log("Sending 'stop-alignment' to the server");
  const sent = await sendToTppa({ Action: 'stop-alignment' });
  // It goes on at the rig, so the page and its stop button stay as well
  if (!sent && running) {
    if (tppaStore.isRunning) tppaStore.problem = { key: 'notStopped' };
    return;
  }
  // Stopping under the tolerance is how the alignment ends: the simple mode's step is done.
  if (simpleModeActive.value && tppaStore.isRunning && isGood.value) {
    markPolarDone();
  }
  clearProblems();
  // While TPPA waits for the axis to be turned by hand it only looks at the stop when paused.
  // Without this it goes on unseen until the axis has been turned.
  if (manual.value && phase.value === 'measuring') {
    websocketService.sendMessage(JSON.stringify({ Action: 'pause-alignment' }));
  }
  tppaStore.endRun();
  // N.I.N.A.'s window goes with it: that is what ends an alignment of the sequence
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
      tppaStore.loadLastResult();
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
  tppaStore.openPages++;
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

  tppaStore.loadLastResult();
  // Stays after leaving the page: the count of the points and the way must not get gaps
  listenToTppa();

  websocketService.setStatusCallback((status) => {
    console.log('status updated tppa ws:', status);
    isConnected.value = status === 'connected';
    // Reconnecting is owned entirely by the websocket service; a second
    // reconnect loop here would race the service's own timer.
  });

  if (websocketService.isOpen()) {
    isConnected.value = true;
  } else {
    websocketService.connect();
  }
});

onBeforeUnmount(() => {
  tppaStore.openPages--;
  websocketService.setStatusCallback(null);
});
</script>
