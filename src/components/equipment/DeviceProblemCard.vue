<template>
  <!-- What to do about a device that did not connect or dropped out. The same card in the device
       rows of the equipment page and in the simple mode; it changes nothing by itself. -->
  <section
    class="flex flex-col gap-2 rounded-control border border-status-warn/50 bg-status-warn/10 p-3"
    :data-testid="`device-problem-${slot.apiName}`"
    :data-problem="problem.kind"
    role="status"
  >
    <div class="flex items-start gap-2">
      <ExclamationTriangleIcon class="mt-0.5 h-5 w-5 shrink-0 text-status-warn" />
      <p class="min-w-0 flex-1 text-sm font-semibold text-content break-words">
        {{
          showDevice
            ? $t('components.deviceProblem.titleWithDevice', { device: deviceName, problem: title })
            : title
        }}
      </p>
      <button
        type="button"
        class="-m-2 flex h-10 w-10 shrink-0 items-center justify-center text-content-muted hover:text-content"
        :aria-label="$t('components.deviceProblem.hide')"
        :title="$t('components.deviceProblem.hide')"
        @click="problemStore.clear(apiAction)"
      >
        <XMarkIcon class="h-5 w-5" />
      </button>
    </div>

    <p class="text-sm text-content-muted">
      {{ $t(`components.deviceProblem.steps.${help.step}`) }}
    </p>

    <div class="flex flex-wrap gap-2">
      <button
        v-for="action in help.main"
        :key="action"
        type="button"
        class="tns-btn-secondary w-auto! grow"
        :disabled="action === 'retry' && (busy || connecting)"
        :data-testid="TEST_IDS[action]"
        @click="emit(action)"
      >
        <Spinner v-if="action === 'retry' && connecting" size="sm" />
        {{ actionLabel(action) }}
      </button>
    </div>

    <button
      type="button"
      class="flex min-h-touch items-center gap-2 self-start text-sm font-semibold text-accent"
      :aria-expanded="open"
      data-testid="device-problem-more"
      @click="open = !open"
    >
      {{ $t('components.deviceProblem.more') }}
      <ChevronDownIcon
        class="h-4 w-4 shrink-0 transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </button>

    <div v-if="open" class="flex flex-col gap-2">
      <div v-if="help.more.length" class="flex flex-wrap gap-2">
        <button
          v-for="action in help.more"
          :key="action"
          type="button"
          class="tns-btn-secondary w-auto! grow"
          :disabled="busy || connecting"
          :data-testid="TEST_IDS[action]"
          @click="emit(action)"
        >
          {{ actionLabel(action) }}
        </button>
      </div>
      <p v-if="help.driverPaused" class="text-xs text-content-muted">
        {{ $t('components.deviceProblem.duringCapture') }}
      </p>
      <dl class="flex flex-col gap-1 text-xs text-content-muted select-text">
        <div v-for="detail in details" :key="detail.labelKey" class="flex flex-wrap gap-x-1">
          <dt>{{ $t(detail.labelKey) }}:</dt>
          <dd class="min-w-0 break-words text-content">{{ detail.value }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon, ExclamationTriangleIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import { apiStore } from '@/store/store';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSerialPortCheck } from '@/composables/useSerialPortOverview';
import { DEVICE_MAP } from '@/utils/equipmentDevices';
import { deviceHelp, hasDriverFinder } from '@/utils/deviceHelp';
import { slotForAction } from '@/utils/deviceSlots';

const props = defineProps({
  // Key of DEVICE_MAP; deviceProblemStore has to hold a problem for it
  apiAction: { type: String, required: true },
  // Translated device type name, e.g. "Camera"
  deviceName: { type: String, required: true },
  // Names the device in the title, where the card does not stand in the device's own row
  showDevice: { type: Boolean, default: false },
  // Off where a driver finder stands next to the card already (setup wizard)
  offerDriver: { type: Boolean, default: true },
  configurable: { type: Boolean, default: false },
  // Something else is connecting
  busy: { type: Boolean, default: false },
});

const emit = defineEmits(['retry', 'ports', 'driver', 'settings']);

const TEST_IDS = {
  retry: 'device-retry',
  ports: 'serial-port-check',
  driver: 'device-driver-finder',
  settings: 'device-settings',
};

const { t } = useI18n();
const store = apiStore();
const problemStore = useDeviceProblemStore();
const sequenceStore = useSequenceStore();
const serialPossible = useSerialPortCheck(() => props.apiAction);

const open = ref(false);
const slot = computed(() => slotForAction(props.apiAction));
const problem = computed(() => problemStore.problemOf(props.apiAction));
const connecting = computed(() => problemStore.isAttemptRunning(props.apiAction));
const settings = computed(() => store.profileInfo?.[DEVICE_MAP[props.apiAction].section]);

const help = computed(() =>
  deviceHelp({
    apiAction: props.apiAction,
    problem: problem.value,
    settings: settings.value,
    isPINS: store.isPINS,
    serialPossible: serialPossible.value,
    finder:
      props.offerDriver && hasDriverFinder(props.apiAction, DEVICE_MAP[props.apiAction].indiType),
    configurable: props.configurable,
    capturing: sequenceStore.sequenceRunning || Boolean(store.cameraInfo.IsExposing),
  })
);

const title = computed(() =>
  connecting.value
    ? t('common.connecting')
    : t(`components.deviceProblem.titles.${problem.value.kind}`)
);

function actionLabel(action) {
  switch (action) {
    case 'retry':
      return t('components.indiSetup.connectAgain');
    case 'ports':
      return t('components.serialPorts.check');
    case 'driver':
      return props.apiAction === 'mountAction'
        ? t('components.mountDriverFinder.openButton')
        : t('components.deviceDriverFinder.openButton', { device: props.deviceName });
    default:
      return t('components.indiSetup.openSettings');
  }
}

const details = computed(() => {
  const { device, detail } = problem.value;
  const driver = ['indi', 'simulator'].includes(help.value.kind) ? settings.value?.IndiDriver : '';
  return [
    { labelKey: 'components.deviceProblem.details.device', value: device.name || device.id },
    { labelKey: 'components.deviceProblem.details.driver', value: driver },
    { labelKey: 'components.deviceProblem.details.answer', value: detail },
  ].filter((entry) => entry.value);
});
</script>
