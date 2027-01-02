<template>
  <!-- The evening: every step with its state, the next move one tap away. The same checks as before
       the start, so nothing new comes up when "Start" is tapped. -->
  <section class="tns-card flex flex-col gap-2">
    <p
      v-if="store.profileStatus === 'loading'"
      class="flex items-center gap-2 text-sm text-content-muted"
      role="status"
    >
      <!-- While the profile loads nobody knows whether the rig is ready -->
      <Spinner size="sm" />{{ $t('components.deviceProfile.loading') }}
    </p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-x-2.5">
        <span
          class="tns-dot w-3! h-3! shrink-0"
          :class="ready ? 'bg-status-ok' : 'bg-status-warn'"
        ></span>
        <h1 class="min-w-0 flex-1 text-lg font-bold leading-tight text-content">
          {{ $t(`components.overview.${titleKey}`) }}
        </h1>
        <span
          v-if="darkText"
          class="shrink-0 text-sm text-content-muted max-[359px]:w-full max-[359px]:pl-5.5"
          >{{ darkText }}</span
        >
      </div>

      <ul class="flex flex-col divide-y divide-line">
        <li v-for="step in steps" :key="step.id" class="flex flex-col gap-1 py-1">
          <component
            :is="step.open ? 'button' : 'div'"
            :type="step.open ? 'button' : undefined"
            class="flex min-h-touch w-full items-center gap-3 text-left"
            :data-testid="`overview-step-${step.id}`"
            :data-state="step.state"
            @click="step.open?.()"
          >
            <Spinner v-if="step.state === 'busy'" size="sm" class="text-accent" />
            <component
              :is="STATE_ICON[step.state].icon"
              v-else
              class="h-6 w-6 shrink-0"
              :class="STATE_ICON[step.state].color"
            />
            <span class="min-w-0 flex-1 leading-tight">
              <span class="block font-semibold text-content">{{ step.title }}</span>
              <span class="block text-sm text-content-muted break-words">{{ step.text }}</span>
            </span>
            <ChevronRightIcon v-if="step.open" class="h-5 w-5 shrink-0 text-content-faint" />
          </component>
          <SimpleActionButton v-if="step.action" class="pb-1" :action="step.action" />
        </li>
      </ul>
    </template>
  </section>

  <SimpleRigCard v-if="problemDevices.length" problemsOnly />

  <section class="tns-card flex flex-col gap-1">
    <h2 class="tns-section-title">{{ $t('components.sequence.title') }}</h2>
    <p v-if="!hasSequence" class="text-sm text-content-muted">
      {{ $t('components.overview.noSteps') }}
    </p>
    <template v-else>
      <template v-if="timeline.length">
        <p class="text-sm text-content-muted">
          {{ $t(`components.overview.${span.isDark ? 'startsNow' : 'startsAtDusk'}`) }}
        </p>
        <ol class="flex flex-col" data-testid="plan-timeline">
          <li v-for="entry in timeline" :key="entry.id" class="flex gap-3">
            <span class="w-11 shrink-0 pt-px text-sm text-content-muted tabular-nums">
              {{ entry.time }}
            </span>
            <span class="relative flex-1 border-l-2 border-accent/50 pb-2 pl-3 leading-tight">
              <span class="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-accent"></span>
              <span class="block font-bold text-content break-words">{{ entry.name }}</span>
              <span class="block text-sm text-content-muted">{{ entry.length }}</span>
            </span>
          </li>
        </ol>
      </template>
      <p v-else-if="targets.length" class="font-bold text-content break-words">
        {{ targets.join(', ') }}
      </p>
      <p v-if="timeLeft?.seconds" class="text-sm text-content-muted">
        {{
          $t(
            timeLeft.atMost ? 'components.overview.takesAtMost' : 'components.overview.takesAbout',
            {
              time: formatDuration(timeLeft.seconds),
            }
          )
        }}
      </p>
      <p v-else class="text-sm text-content-muted">{{ $t('components.overview.openEnd') }}</p>
    </template>
  </section>
</template>

<script setup>
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
  CheckCircleIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
  MinusCircleIcon,
} from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useCameraStore } from '@/store/cameraStore';
import { useDeviceSheetStore } from '@/store/deviceSheetStore';
import { useNativeGuiderStore } from '@/store/nativeGuiderStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import Spinner from '@/components/helpers/Spinner.vue';
import SimpleActionButton from '@/components/simpleMode/SimpleActionButton.vue';
import SimpleRigCard from '@/components/simpleMode/SimpleRigCard.vue';
import { useConnectAction } from '@/composables/useConnectAction';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { useImagingQuality } from '@/composables/useImagingQuality';
import { useLastAutofocus } from '@/composables/useLastAutofocus';
import { isBackendRefusal, toastBackendError } from '@/utils/backendErrors';
import { slotForApiName, slotNameKey } from '@/utils/deviceSlots';
import { localDecimal } from '@/utils/localeNumber';
import { sequencePreflight } from '@/utils/rigChecks';
import {
  FRAME_OVERHEAD_SECONDS,
  formatClock,
  formatDuration,
  summarizeTargets,
} from '@/utils/sequenceSimple';
import { sequenceImagesUnguided } from '@/utils/sequenceProgress';
import { dsoContainerName } from '@/utils/sequenceTargets';
import { isInNight, nightKey } from '@/utils/simpleMode';

const props = defineProps({
  hasSequence: { type: Boolean, required: true },
  /** Names of the targets still to come */
  targets: { type: Array, required: true },
  /** sequenceTimeLeft() */
  timeLeft: { type: Object, default: null },
  /** nightSpan() */
  span: { type: Object, default: null },
  nowMs: { type: Number, required: true },
  /** "Connect" is the main action of the page and shown there */
  connectLeads: { type: Boolean, default: false },
});

const STATE_ICON = {
  done: { icon: CheckCircleIcon, color: 'text-status-ok' },
  warn: { icon: ExclamationTriangleIcon, color: 'text-status-warn' },
  // Nothing to do, or nobody can tell whether it was done
  open: { icon: MinusCircleIcon, color: 'text-content-faint' },
};

const { t } = useI18n();
const router = useRouter();
const store = apiStore();
const cameraStore = useCameraStore();
const deviceSheet = useDeviceSheetStore();
const sequenceV2Store = useSequenceV2Store();
const { equipmentToConnect, isDeviceConnected, problemDevices } = useEquipmentConnection();
const nativeGuiderStore = useNativeGuiderStore();
const { guideRms, guiderState, guiding, usesNativeGuider } = useImagingQuality();
const connectAction = useConnectAction();
const { timestamp: lastAf, failed: lastAfFailed } = useLastAutofocus();

const warnings = computed(() => {
  const { mountInfo, cameraInfo, guiderInfo, safetyInfo } = store;
  const tree = store.sequenceEditorAvailable ? sequenceV2Store.data : [];
  return sequencePreflight({ mountInfo, cameraInfo, guiderInfo, safetyInfo }, tree, null);
});
const warningText = (...keys) => {
  const warning = warnings.value.find(({ key }) => keys.includes(key));
  return warning ? t(`components.rigChecks.${warning.key}`, warning.params) : '';
};

const devicesStep = computed(() => {
  const step = { id: 'devices', title: t('components.overview.steps.devices') };
  const action = props.connectLeads ? null : connectAction.value;
  // No device is known then, which does not mean that none is set up
  if (store.profileStatus === 'error') {
    return { ...step, state: 'warn', text: t('components.deviceProfile.failed'), action };
  }
  const open = () => router.push('/equipment');
  const total = equipmentToConnect.value.length;
  if (!total) {
    return { ...step, state: 'warn', text: t('components.simpleMode.rig.empty'), action };
  }
  const missing = equipmentToConnect.value.filter(({ apiName }) => !isDeviceConnected(apiName));
  if (missing.length) {
    const names = missing
      .map(({ apiName }) => t(slotNameKey(slotForApiName(apiName).apiAction)))
      .join(', ');
    const text = t('components.overview.devicesMissing', { names });
    return { ...step, state: 'warn', text, action, open };
  }
  return { ...step, state: 'done', text: t('components.overview.allConnected'), open };
});

const mountStep = computed(() => {
  if (!store.mountInfo.Connected) return null;
  const warning = warningText('mountParked', 'mountNotTracking');
  const parked = store.mountInfo.AtPark;
  return {
    id: 'mount',
    title: t('components.overview.steps.mount'),
    state: warning ? 'warn' : parked ? 'open' : 'done',
    text:
      warning ||
      t(parked ? 'components.overview.steps.unparksItself' : 'components.statusBar.mount.tracking'),
    open: () => deviceSheet.open('mount'),
  };
});

const busy = reactive({ cool: false });
// The profile's temperature and ramp, as on the camera page
const coolAction = computed(() => {
  const temp = Number(cameraStore.targetTemp ?? NaN);
  if (!Number.isFinite(temp)) return null;
  return {
    label: t('components.simpleMode.steps.cool.start', { temp }),
    busy: busy.cool,
    run: async () => {
      busy.cool = true;
      try {
        const response = await cameraStore.startCooling(
          temp,
          store.profileInfo?.CameraSettings?.CoolingDuration
        );
        if (isBackendRefusal(response)) {
          toastBackendError(response, 'components.simpleMode.steps.cool.failed');
        }
      } finally {
        busy.cool = false;
      }
    },
  };
});
const cameraStep = computed(() => {
  const { Connected, Name, CanSetTemperature, CoolerOn, Temperature } = store.cameraInfo;
  if (!Connected) return null;
  const step = {
    id: 'camera',
    title: t('components.connectEquipment.camera.name'),
    open: () => deviceSheet.open('camera'),
  };
  // Nothing to cool, but its sheet also has the gain and the readout mode
  if (!CanSetTemperature)
    return { ...step, state: 'done', text: Name || t('components.overview.allConnected') };
  if (cameraStore.coolingState === 'cooling') {
    return {
      ...step,
      state: 'busy',
      text: `${localDecimal(Temperature, 1)} °C · ${t('components.overview.coolingTarget', { temp: cameraStore.targetTemp })}`,
    };
  }
  const warning = warningText('coolerOff', 'cameraNotAtSetpoint');
  if (warning)
    return { ...step, state: 'warn', text: warning, action: !CoolerOn && coolAction.value };
  if (!CoolerOn)
    return { ...step, state: 'open', text: t('components.overview.steps.coolsItself') };
  return { ...step, state: 'done', text: `${localDecimal(Temperature, 1)} °C` };
});

const focusStep = computed(() => {
  if (!store.focuserInfo.Connected) return null;
  const step = {
    id: 'focus',
    title: t('components.simpleMode.steps.focus.title'),
    open: () => deviceSheet.open('autofocus'),
  };
  if (store.focuserAfInfo?.autofocus_running) {
    return { ...step, state: 'busy', text: t('components.simpleMode.cockpit.activity.autofocus') };
  }
  const night = nightKey(new Date(props.nowMs));
  if (!lastAf.value || !isInNight(lastAf.value, night)) {
    return { ...step, state: 'open', text: t('components.overview.steps.focusLater') };
  }
  const time = formatClock(new Date(lastAf.value).getTime());
  return {
    ...step,
    state: lastAfFailed.value ? 'warn' : 'done',
    text: t(`components.simpleMode.steps.focus.${lastAfFailed.value ? 'lastFailed' : 'lastRun'}`, {
      time,
    }),
  };
});

// The rig does not remember an alignment, so this one is only offered
const polarStep = computed(() =>
  store.mountInfo.Connected && store.cameraInfo.Connected
    ? {
        id: 'polar',
        title: t('components.simpleMode.steps.polar.title'),
        state: 'open',
        text: t('components.overview.steps.polar'),
        open: () => {
          router.push('/polar-alignment');
        },
      }
    : null
);

// The built-in guider reports changes over its feed; where it stands now has to be asked once
watch(
  () => usesNativeGuider.value && store.guiderInfo.Connected,
  (connected) => {
    if (connected) nativeGuiderStore.refreshStatus();
  },
  { immediate: true }
);
const guidingStep = computed(() => {
  if (!store.guiderInfo.Connected) return null;
  const step = {
    id: 'guiding',
    title: t('components.overview.steps.guider'),
    open: () => deviceSheet.open('guider'),
  };
  const stateText = (state) => t(`components.simpleMode.guiderState.${state}`);
  if (guiding.value) {
    const rms = guideRms.value?.total;
    const text = stateText('Guiding') + (rms ? ` · RMS ${localDecimal(rms, 2)}″` : '');
    return { ...step, state: 'done', text };
  }
  if (guiderState.value === 'Calibrating') {
    return { ...step, state: 'busy', text: stateText('Calibrating') };
  }
  if (guiderState.value === 'LostLock') {
    return { ...step, state: 'warn', text: stateText('LostLock') };
  }
  if (store.sequenceEditorAvailable && sequenceImagesUnguided(sequenceV2Store.data)) {
    return { ...step, state: 'warn', text: t('components.overview.steps.noGuiding') };
  }
  // Only the built-in guider tells whether it is calibrated
  if (!usesNativeGuider.value) {
    return { ...step, state: 'done', text: t('components.simpleMode.rig.connected') };
  }
  return nativeGuiderStore.isCalibrated
    ? { ...step, state: 'done', text: t('components.simpleMode.steps.guide.calibratedSummary') }
    : {
        ...step,
        state: 'open',
        text: t('components.guider.native.alerts.NotCalibrated.title'),
      };
});

// Warnings without a step of their own. Missing devices are told by the first step.
const OTHERS = {
  noExposures: 'components.sequence.title',
  unsafe: 'components.overview.steps.safety',
  guiderNotConnected: 'components.overview.steps.guider',
};
const otherSteps = computed(() =>
  warnings.value
    .filter(({ key }) => OTHERS[key])
    // An empty sequence is told by its own card
    .filter(({ key }) => key !== 'noExposures' || props.hasSequence)
    .filter(
      ({ key }) =>
        key !== 'guiderNotConnected' ||
        !equipmentToConnect.value.some(({ apiName }) => apiName === 'guider')
    )
    .map(({ key, params }) => ({
      id: key,
      title: t(OTHERS[key]),
      state: 'warn',
      text: t(`components.rigChecks.${key}`, params),
      open: key === 'noExposures' ? () => router.push('/sequence') : undefined,
    }))
);

const steps = computed(() =>
  [
    devicesStep.value,
    ...otherSteps.value,
    mountStep.value,
    cameraStep.value,
    focusStep.value,
    polarStep.value,
    guidingStep.value,
  ].filter(Boolean)
);
const ready = computed(() => steps.value.every(({ state }) => state !== 'warn'));

// An empty sequence cannot start, however ready the rig is
const titleKey = computed(() => {
  if (!ready.value) return 'notReady';
  return props.hasSequence ? 'ready' : 'rigReady';
});

// When which target is due, only where the sequence proves its length: a loop that ends with the
// altitude or the safety monitor has no clock times
const timeline = computed(() => {
  if (!props.span || !props.timeLeft?.seconds || props.timeLeft.atMost) return [];
  const startMs = props.span.isDark ? props.nowMs : props.span.duskMs;
  return summarizeTargets(sequenceV2Store.data, {
    overheadSeconds: FRAME_OVERHEAD_SECONDS,
    nowMs: startMs,
  })
    .targets.filter(({ remainingSeconds }) => remainingSeconds > 0)
    .map(({ container, startMs: from, remainingSeconds }) => ({
      id: container.Id,
      time: formatClock(from),
      name: dsoContainerName(container),
      length: formatDuration(remainingSeconds),
    }));
});

const SOON_MS = 3 * 3600000;
const darkText = computed(() => {
  if (!props.span) return '';
  if (props.span.isDark) return t('components.overview.dark');
  const leftMs = props.span.duskMs - props.nowMs;
  return leftMs < SOON_MS
    ? t('components.overview.darkIn', { time: formatDuration(leftMs / 1000) })
    : t('components.overview.darkFrom', { time: formatClock(props.span.duskMs) });
});
</script>
