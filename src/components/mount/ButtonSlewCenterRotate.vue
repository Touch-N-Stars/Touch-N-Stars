<template>
  <div class="w-full">
    <div class="flex items-stretch border border-line-strong rounded-control overflow-hidden">
      <button
        type="button"
        data-testid="slew-button"
        :disabled="(!canStop && (busy || props.disabled)) || !store.mountInfo.Connected"
        class="flex-1 py-1.5 rounded-none border-0"
        :class="canStop ? 'tns-btn-danger' : secondary ? 'tns-btn-secondary' : 'tns-btn-primary'"
        @click="handleMainAction"
      >
        <StopCircleIcon v-if="canStop" class="w-6 h-6 shrink-0" />
        <Spinner v-else-if="busy" size="sm" class="shrink-0" />
        <span class="min-w-0">
          <span class="block">
            {{ $t(`components.slewAndCenter.${canStop ? 'stop' : 'goToTarget'}`) }}
          </span>
          <span class="block text-xs font-normal opacity-90" data-testid="slew-detail">
            {{ $t(`components.slewAndCenter.${step ? `steps.${step}` : `modes.${mode}.short`}`) }}
          </span>
        </span>
      </button>
      <button
        type="button"
        data-testid="slew-mode-button"
        :disabled="busy || props.disabled"
        :aria-label="$t('components.slewAndCenter.modeTitle')"
        :title="$t('components.slewAndCenter.modeTitle')"
        aria-haspopup="dialog"
        class="shrink-0 min-w-touch flex items-center justify-center border-l border-line-strong bg-surface-3 text-content-muted transition-colors hover:bg-surface-2 hover:text-content disabled:opacity-50 disabled:cursor-not-allowed"
        @click="showModes = true"
      >
        <ChevronDownIcon class="w-5 h-5" />
      </button>
    </div>

    <Modal
      :show="showModes"
      max-width="max-w-md"
      zIndex="z-modal-nested"
      @close="showModes = false"
    >
      <template #header>
        <h2 class="text-xl font-bold">{{ $t('components.slewAndCenter.modeTitle') }}</h2>
      </template>
      <template #body>
        <div class="w-full flex flex-col gap-4">
          <div role="radiogroup" class="flex flex-col gap-2">
            <button
              v-for="option in SLEW_MODES"
              :key="option"
              type="button"
              role="radio"
              :aria-checked="mode === option"
              :disabled="option === 'rotate' && !store.rotatorInfo.Connected"
              :data-testid="`slew-mode-${option}`"
              class="flex items-start gap-3 min-h-touch p-3 rounded-control border text-left transition-colors disabled:cursor-not-allowed"
              :class="
                mode === option
                  ? 'border-accent bg-accent/10'
                  : 'border-line-strong bg-surface-2 enabled:hover:bg-surface-3'
              "
              @click="chooseMode(option)"
            >
              <span
                class="mt-0.5 w-5 h-5 shrink-0 rounded-full border-2 flex items-center justify-center"
                :class="mode === option ? 'border-accent' : 'border-content-faint'"
              >
                <span v-if="mode === option" class="w-2.5 h-2.5 rounded-full bg-accent"></span>
              </span>
              <span class="min-w-0">
                <span
                  class="block font-semibold"
                  :class="
                    option === 'rotate' && !store.rotatorInfo.Connected
                      ? 'text-content-muted'
                      : 'text-content'
                  "
                >
                  {{ $t(`components.slewAndCenter.modes.${option}.title`) }}
                </span>
                <span class="block text-sm text-content-muted">
                  {{ $t(`components.slewAndCenter.modes.${option}.hint`) }}
                </span>
                <span
                  v-if="option === 'rotate' && !store.rotatorInfo.Connected"
                  class="block text-sm text-status-warn"
                >
                  {{ $t('components.slewAndCenter.noRotator') }}
                </span>
              </span>
            </button>
          </div>

          <div class="border-t border-line pt-4">
            <SettingInput
              labelKey="components.mount.settings.telescope_settle_time"
              settingKey="TelescopeSettings-SettleTime"
              :modelValue="store.profileInfo.TelescopeSettings.SettleTime"
              :max="600"
            />
          </div>
        </div>
      </template>
    </Modal>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useToastStore } from '@/store/toastStore';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { useI18n } from 'vue-i18n';
import { SLEW_MODES, slewMode, slewModeSettings } from '@/utils/slewMode';
import { wait } from '@/utils/utils';
import Spinner from '@/components/helpers/Spinner.vue';
import Modal from '@/components/helpers/Modal.vue';
import SettingInput from '@/components/helpers/settings/UpdateProfileNumber.vue';
import { ChevronDownIcon, StopCircleIcon } from '@heroicons/vue/24/outline';

const store = apiStore();
const framingStore = useFramingStore();
const settingsStore = useSettingsStore();
const toastStore = useToastStore();
const { t } = useI18n();
const showModes = ref(false);

const isCentering = computed(() => framingStore.isSlewingAndCentering && !store.mountIsSlewing);
const canStop = computed(() => store.mountIsSlewing || isCentering.value);
const busy = computed(
  () => framingStore.isSlewing || framingStore.isSlewingAndCentering || framingStore.isRotating
);

// What a tap does. A rotator that is not there leaves the choice as it is and is left out.
const mode = computed(() => slewMode(settingsStore.mount, store.rotatorInfo.Connected));

// What the rig is doing now. While it neither slews nor rotates it exposes and solves.
const step = computed(() => {
  if (store.mountIsSlewing) return 'slewing';
  if (!isCentering.value) return '';
  if (store.rotatorInfo.Connected && store.rotatorInfo.IsMoving) return 'rotating';
  return mode.value === 'slew' ? 'slewing' : 'centering';
});

// While slewing this button turns into the stop action. Stopping a moving mount
// stays a single tap on purpose — no confirmation in front of an emergency stop.
// While the mount stands still for exposing, solving or the wait before the next centering
// attempt, it turns into a cancel - an unreachable target (house, tree) would otherwise keep
// NINA retrying for many minutes.
function handleMainAction() {
  if (store.mountIsSlewing) {
    framingStore.slewStop();
    return;
  }
  if (isCentering.value) {
    framingStore.cancelSlewAndCenter();
    return;
  }
  slew();
}

function chooseMode(chosen) {
  Object.assign(settingsStore.mount, slewModeSettings(chosen));
  settingsStore.saveMountSettings();
  showModes.value = false;
}

const props = defineProps({
  raAngle: Number,
  decAngle: Number,
  disabled: Boolean,
  // Another action leads where this is shown
  secondary: Boolean,
  // Name of the target, remembered with the slew so the plan can pick it up
  name: { type: String, default: '' },
});
const emit = defineEmits(['finished']);

async function unparkMount() {
  if (store.mountInfo.AtPark) {
    try {
      const response = await apiService.mountAction('unpark');
      if (!response.Success) return;
      await wait(2000);
      console.log(t('components.mount.control.unpark'));
    } catch (error) {
      console.log(t('components.mount.control.errors.unpark'));
    }
  }
}

async function slew() {
  try {
    await unparkMount(); // Überprüfen und Entparken, falls erforderlich
    if (framingStore.slewIsStopt) return;
    const rotate = mode.value === 'rotate';
    const center = mode.value !== 'slew';
    const response = await framingStore.slewAndCenterRotate(
      props.raAngle,
      props.decAngle,
      center,
      rotate,
      props.name
    );
    // A failed centering (no star database, wrong focal length) used to end without a word,
    // and a successful one too - the user could not tell the two apart.
    if (framingStore.slewCancelled) return;
    if (reportBackendRefusal(response, 'components.slewAndCenter.failed')) return;
    // Stopped by somebody
    if (response?.Success === false) return;
    if (center && response?.Success === true) {
      toastStore.showToast({
        type: 'success',
        title: t('components.slewAndCenter.centeredTitle'),
        message: props.name
          ? t('components.slewAndCenter.centeredNamed', { name: props.name })
          : t('components.slewAndCenter.centered'),
      });
    }
    emit('finished'); // Emit Event nach Erfolg
  } catch (error) {
    console.error('Slew error:', error);
  }
}
</script>
