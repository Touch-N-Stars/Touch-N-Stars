<template>
  <Modal
    :show="true"
    :disableClose="step === 'restarting'"
    zIndex="z-top"
    maxWidth="max-w-sm"
    :bodyMaxHeight="step === 'shutdown' ? 'max-h-full' : undefined"
    @close="emit('close')"
  >
    <template #header>
      <h2 class="text-xl font-bold text-white">{{ title }}</h2>
    </template>
    <template #body>
      <!-- Step 1: pick the action -->
      <div v-if="step === 'choose'" class="w-full space-y-4">
        <p class="text-content-muted text-sm text-center">
          {{ $t('components.settings.system.info') }}
        </p>
        <div class="flex justify-center gap-3">
          <button @click="requestAction('restart')" class="tns-btn-danger gap-2 max-w-40">
            <ArrowPathIcon class="h-5 w-5 shrink-0" />
            {{ $t('components.settings.system.restart') }}
          </button>
          <button @click="requestAction('shutdown')" class="tns-btn-danger gap-2 max-w-40">
            <PowerIcon class="h-5 w-5 shrink-0" />
            {{ $t('components.settings.system.shutdown') }}
          </button>
        </div>
        <div v-if="secureObservatory.supported" class="border-t border-line pt-4 space-y-2">
          <p class="text-content-muted text-sm text-center">
            {{ $t('components.secureObservatory.powerHint') }}
          </p>
          <button
            class="tns-btn-secondary gap-2"
            data-testid="power-end-night"
            @click="openEndNight"
          >
            <MoonIcon class="h-5 w-5 shrink-0" />
            {{ $t('components.secureObservatory.open') }}
          </button>
        </div>
      </div>

      <!-- Step 2: confirm -->
      <div v-else-if="step === 'confirm'" class="w-full space-y-6">
        <p class="text-content">
          {{
            action === 'shutdown'
              ? $t('components.settings.system.confirmShutdown')
              : $t('components.settings.system.confirmRestart')
          }}
        </p>

        <p v-if="shutdownError" class="text-sm text-status-danger wrap-break-word">
          {{ $t('components.settings.system.shutdownFailed', { reason: shutdownError }) }}
        </p>

        <!-- What the shutdown would leave as it is -->
        <div
          v-if="rigWarnings.length"
          class="rounded border border-status-warn/50 bg-status-warn/10 p-3 space-y-2"
          data-testid="power-rig-warnings"
        >
          <p class="text-sm font-medium text-status-warn">
            {{ $t('components.rigChecks.shutdownTitle') }}
          </p>
          <ul class="list-disc pl-5 text-sm text-content space-y-1">
            <li v-for="warning in rigWarnings" :key="warning.key">
              {{ $t(`components.rigChecks.${warning.key}`, warning.params) }}
            </li>
          </ul>
          <button
            v-if="secureObservatory.supported"
            class="tns-btn-secondary gap-2"
            @click="openEndNight"
          >
            <MoonIcon class="h-5 w-5 shrink-0" />
            {{ $t('components.rigChecks.endNightFirst') }}
          </button>
        </div>

        <div class="flex justify-end gap-3">
          <button @click="cancel" class="tns-btn-secondary w-auto!">
            {{ $t('common.cancel') }}
          </button>
          <button @click="execute" class="tns-btn-danger w-auto!">
            {{ confirmLabel }}
          </button>
        </div>
      </div>

      <!-- Step 3a: restart in progress, page reloads after the countdown -->
      <div v-else-if="step === 'restarting'" class="text-center space-y-4">
        <ArrowPathIcon class="h-12 w-12 mx-auto text-status-warn animate-spin" />
        <p class="text-content">{{ $t('components.settings.system.restartInfoMessage') }}</p>
      </div>

      <!-- Step 3b: shutdown sent, the backend is gone -->
      <div v-else class="text-center space-y-4">
        <PowerIcon class="h-12 w-12 mx-auto text-status-danger" />
        <p class="text-content">{{ $t('components.settings.system.shutdownInfoMessage') }}</p>
        <p v-if="shutdownConfirmed && isPins" class="text-content">
          {{ $t('components.settings.system.shutdownPowerHint') }}
        </p>
        <div v-if="shutdownConfirmed" class="border-t border-line pt-4 space-y-2">
          <p class="font-semibold text-content">{{ $t(coffeeLine) }}</p>
          <p class="text-sm text-content-muted">
            {{ $t('components.settings.system.coffee.message') }}
          </p>
          <a
            href="https://ko-fi.com/touchnstars"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-2 min-h-11 px-3 rounded-lg text-accent border border-accent/40 hover:bg-accent/10"
          >
            <svg
              aria-hidden="true"
              class="size-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                d="M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 10h1.5a3 3 0 0 1 0 6H17M6 3v2m4-3v4m4-3v2"
              />
            </svg>
            {{ $t('components.settings.system.coffee.link') }}
          </a>
          <p class="text-sm italic text-content-muted">
            {{ $t('components.settings.system.coffee.farewell') }}
          </p>
        </div>
        <div class="flex justify-center mt-4">
          <button @click="emit('close')" class="tns-btn-secondary w-auto!">
            {{ $t('common.close') }}
          </button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { ref, computed, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowPathIcon, MoonIcon, PowerIcon } from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSecureObservatoryStore } from '@/store/secureObservatoryStore';
import { shutdownRigCheck } from '@/utils/rigChecks';

// Restart / shutdown of the backend host. With `initialAction` the picker is
// skipped and the dialog opens directly on the confirmation (settings page);
// without it the user picks the action first (status bar chip).
const props = defineProps({
  initialAction: {
    type: String,
    default: null,
    validator: (v) => v === null || ['restart', 'shutdown'].includes(v),
  },
});

const emit = defineEmits(['close']);
const { t } = useI18n();

const store = apiStore();
const sequenceStore = useSequenceStore();
const secureObservatory = useSecureObservatoryStore();
// The "End night" entries only show once the plugin confirmed it has the endpoint.
secureObservatory.checkSupport();

const action = ref(props.initialAction);

// Read once: the flag may be gone as soon as the box no longer answers.
const isPins = store.isPINS;
// The box has answered that it goes down. Only then may the user be told to cut the power.
const shutdownConfirmed = ref(false);
const shutdownError = ref('');
const coffeeLine = ref('');

function nextCoffeeLine() {
  const lines = [
    'photons',
    'power',
    'sleep',
    'stars',
    'cooling',
    'bugs',
    'software',
    'parking',
    'stacking',
    'focus',
    'developer',
    'guiding',
    'clouds',
    'caffeine',
    'battery',
  ];
  const key = 'tns.shutdown.coffeeIndex';
  let index = 0;
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isInteger(saved) && saved >= 0 && saved < lines.length) index = saved;
    localStorage.setItem(key, String((index + 1) % lines.length));
  } catch {
    // Storage may be disabled. Keep the shutdown confirmation usable.
  }
  return `components.settings.system.coffee.lines.${lines[index]}`;
}

// Shutting the host down under a running sequence, an unparked mount or a cold camera leaves
// the rig like that until someone gets to it.
const rigWarnings = computed(() =>
  shutdownRigCheck(
    {
      mountInfo: store.mountInfo,
      cameraInfo: store.cameraInfo,
      domeInfo: store.domeInfo,
      flatdeviceInfo: store.flatdeviceInfo,
    },
    sequenceStore.sequenceRunning
  )
);

const confirmLabel = computed(() => {
  if (!rigWarnings.value.length) return t('common.confirm');
  return action.value === 'shutdown'
    ? t('components.rigChecks.shutdownAnyway')
    : t('components.rigChecks.restartAnyway');
});

function openEndNight() {
  emit('close');
  secureObservatory.openDialog();
}
const step = ref(props.initialAction ? 'confirm' : 'choose');

const RESTART_RELOAD_DELAY_MS = 10000;
let reloadTimer = null;

const title = computed(() => {
  if (step.value === 'restarting') return t('components.settings.system.restartInfoTitle');
  if (step.value === 'shutdown') return t('components.settings.system.shutdownInfoTitle');
  if (step.value === 'confirm') return t('components.settings.system.confirmation');
  return t('components.settings.system.title');
});

function requestAction(next) {
  action.value = next;
  shutdownError.value = '';
  step.value = 'confirm';
}

// Back to the picker when the dialog started there, otherwise the dialog is done.
function cancel() {
  if (props.initialAction) {
    emit('close');
    return;
  }
  action.value = null;
  step.value = 'choose';
}

async function execute() {
  if (action.value === 'restart') {
    apiService.restart();
    console.log('[SystemPowerModal] System restarting...');
    step.value = 'restarting';
    reloadTimer = setTimeout(() => location.reload(), RESTART_RELOAD_DELAY_MS);
  } else {
    shutdownError.value = '';
    shutdownConfirmed.value = false;
    console.log('[SystemPowerModal] System shutting down...');
    step.value = 'shutdown';
    // Without an answer (connection cut off by the shutdown itself) neither flag is set.
    const response = await apiService.shutdown();
    if (response?.success === true) {
      shutdownConfirmed.value = true;
      coffeeLine.value = nextCoffeeLine();
    } else if (response?.success === false) {
      shutdownError.value = response.error || t('components.backendErrors.noReason');
      step.value = 'confirm';
    }
  }
}

onBeforeUnmount(() => clearTimeout(reloadTimer));
</script>
