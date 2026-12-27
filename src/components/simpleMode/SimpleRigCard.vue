<template>
  <!-- `embedded`: inside the "connect" step, which already names it - no card, no title.
       `hideAction`: "Connect everything" is the page's main action and shown there.
       `problemsOnly`: just what did not connect or dropped out. -->
  <section class="flex flex-col gap-3" :class="embedded || problemsOnly ? '' : 'tns-card'">
    <h2 v-if="!embedded && !problemsOnly" class="tns-section-title">
      {{ $t('components.simpleMode.rig.title') }}
    </h2>

    <p
      v-if="store.profileStatus === 'loading'"
      class="flex items-center gap-2 text-sm text-content-muted"
      role="status"
    >
      <Spinner size="sm" />{{ $t('components.deviceProfile.loading') }}
    </p>
    <p v-else-if="store.profileStatus === 'error'" class="text-sm text-status-warn" role="alert">
      {{ $t('components.deviceProfile.failed') }}
    </p>
    <p v-else-if="devices.length === 0" class="text-sm text-content-muted">
      {{ $t('components.simpleMode.rig.empty') }}
    </p>

    <template v-else>
      <!-- What did not connect or dropped out comes first: below the list nobody would see it.
           One problem is open at a time; several at once would push everything else away. -->
      <template v-for="device in problems" :key="device.apiAction">
        <DeviceProblemCard
          v-if="device.apiAction === openProblem"
          showDevice
          :apiAction="device.apiAction"
          :deviceName="device.label"
          :configurable="store.isPINS"
          :busy="isConnecting"
          @retry="retryDevice(device.apiName)"
          @ports="openPorts(device.apiAction)"
          @driver="openFinder(device.apiAction)"
          @settings="router.push({ path: '/equipment', query: { device: device.apiName } })"
        />
        <button
          v-else
          type="button"
          class="flex min-h-touch w-full items-center gap-2 rounded-control border border-status-warn/50 px-3 py-2 text-left"
          :data-testid="`device-problem-line-${device.apiName}`"
          @click="pickedProblem = device.apiAction"
        >
          <ExclamationTriangleIcon class="h-5 w-5 shrink-0 text-status-warn" />
          <span class="min-w-0 flex-1 text-sm text-content break-words">{{ device.title }}</span>
          <ChevronDownIcon class="h-4 w-4 shrink-0 text-content-faint" />
        </button>
      </template>

      <!-- Two columns on every screen: eight devices in one column fill a phone twice -->
      <ul v-if="!problemsOnly" class="grid grid-cols-2 gap-2">
        <li
          v-for="device in devices"
          :key="device.apiName"
          class="flex items-center gap-2 rounded-chip bg-surface-2 px-2.5 py-2 min-h-14"
        >
          <span class="tns-dot w-2.5! h-2.5!" :class="device.dot"></span>
          <span class="flex-1 min-w-0 leading-tight">
            <span class="block text-sm font-semibold text-content break-words">{{
              device.label
            }}</span>
            <span class="block text-xs text-content-muted break-words">{{ device.detail }}</span>
          </span>
        </li>
      </ul>
    </template>

    <SimpleActionButton v-if="!hideAction && !problemsOnly" :action="connectAction" />

    <div
      v-if="!problemsOnly && devices.length && store.isPINS && !isConnecting && !mountInProfile"
      class="flex flex-col gap-2"
    >
      <p class="text-xs text-content-muted">{{ $t('components.simpleMode.rig.noMountHint') }}</p>
      <button type="button" class="tns-btn-secondary" @click="openFinder('mountAction')">
        {{ $t('components.mountDriverFinder.openButton') }}
      </button>
    </div>

    <!-- Not while the profile loads: which devices there are to change is not known yet -->
    <router-link
      v-if="!problemsOnly && store.profileStatus !== 'loading'"
      to="/equipment"
      class="flex items-center self-start min-h-touch text-xs text-accent underline"
    >
      {{ $t('components.simpleMode.rig.changeDevices') }}
    </router-link>

    <DriverFinderDialog
      :show="showFinder"
      :apiAction="finderFor"
      :deviceName="$t(slotNameKey(finderFor))"
      :connected="Boolean(isDeviceConnected(slotForAction(finderFor).apiName))"
      @close="showFinder = false"
    />
    <SerialPortOverviewDialog
      :show="showPorts"
      :focusAction="portsFor"
      @close="showPorts = false"
    />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ChevronDownIcon, ExclamationTriangleIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useCameraStore } from '@/store/cameraStore';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import Spinner from '@/components/helpers/Spinner.vue';
import SimpleActionButton from '@/components/simpleMode/SimpleActionButton.vue';
import DeviceProblemCard from '@/components/equipment/DeviceProblemCard.vue';
import DriverFinderDialog from '@/components/equipment/DriverFinderDialog.vue';
import SerialPortOverviewDialog from '@/components/equipment/serialPorts/SerialPortOverviewDialog.vue';
import { useConnectAction } from '@/composables/useConnectAction';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { slotForAction, slotForApiName, slotNameKey } from '@/utils/deviceSlots';
import { localDecimal } from '@/utils/localeNumber';

defineProps({
  embedded: { type: Boolean, default: false },
  hideAction: { type: Boolean, default: false },
  problemsOnly: { type: Boolean, default: false },
});

const { t } = useI18n();
const store = apiStore();
const router = useRouter();
const cameraStore = useCameraStore();
const problemStore = useDeviceProblemStore();
const { isConnecting, problemDevices, equipmentToConnect, isDeviceConnected, retryDevice } =
  useEquipmentConnection();
const connectAction = useConnectAction();

function deviceLabel(apiName) {
  return t(slotNameKey(slotForApiName(apiName).apiAction));
}

function formatTemp(value) {
  return Number.isFinite(value) ? `${localDecimal(value, 1)} °C` : '';
}

function connectedDetail(apiName) {
  switch (apiName) {
    case 'camera': {
      const info = store.cameraInfo;
      const parts = [formatTemp(info.Temperature)];
      if (info.IsExposing) parts.push(t('components.simpleMode.rig.exposing'));
      else if (cameraStore.coolingState === 'cooling')
        parts.push(
          t('components.simpleMode.rig.coolingTo', { temp: formatTemp(cameraStore.targetTemp) })
        );
      return parts.filter(Boolean).join(' · ');
    }
    case 'mount': {
      const info = store.mountInfo;
      if (store.mountIsParked) return t('components.simpleMode.rig.parked');
      if (store.mountIsSlewing) return t('components.simpleMode.rig.slewing');
      return info.TrackingEnabled
        ? t('components.simpleMode.rig.tracking')
        : t('components.simpleMode.rig.notTracking');
    }
    case 'focuser':
      return store.focuserAfInfo?.autofocus_running
        ? t('components.simpleMode.rig.autofocusRunning')
        : t('components.simpleMode.rig.position', { position: store.focuserInfo.Position ?? '–' });
    case 'filter':
      return store.filterInfo.SelectedFilter?.Name ?? '';
    case 'guider':
      return store.guiderInfo.State
        ? t(`components.simpleMode.guiderState.${guiderStateKey(store.guiderInfo.State)}`)
        : '';
    default:
      return '';
  }
}

const GUIDER_STATE_KEYS = [
  'Guiding',
  'Calibrating',
  'Looping',
  'LostLock',
  'Paused',
  'Reacquiring',
];

function guiderStateKey(state) {
  return GUIDER_STATE_KEYS.includes(state) ? state : 'Idle';
}

const showFinder = ref(false);
const finderFor = ref('mountAction');
const showPorts = ref(false);
const portsFor = ref('');

function openFinder(apiAction) {
  finderFor.value = apiAction;
  showFinder.value = true;
}

function openPorts(apiAction) {
  portsFor.value = apiAction;
  showPorts.value = true;
}

const problems = computed(() =>
  problemDevices.value.map(({ apiName }) => {
    const { apiAction } = slotForApiName(apiName);
    const label = deviceLabel(apiName);
    const { kind } = problemStore.problemOf(apiAction);
    return {
      apiName,
      apiAction,
      label,
      title: t('components.deviceProblem.titleWithDevice', {
        device: label,
        problem: t(`components.deviceProblem.titles.${kind}`),
      }),
    };
  })
);
// The one picked, as long as it is there, else the first
const pickedProblem = ref('');
const openProblem = computed(
  () =>
    (problems.value.find((device) => device.apiAction === pickedProblem.value) ?? problems.value[0])
      ?.apiAction ?? ''
);

const mountInProfile = computed(() =>
  equipmentToConnect.value.some((device) => device.apiName === 'mount')
);
const devices = computed(() =>
  equipmentToConnect.value.map((device) => {
    const entry = { apiName: device.apiName, label: deviceLabel(device.apiName) };
    if (isDeviceConnected(device.apiName)) {
      const detail = connectedDetail(device.apiName) || t('components.simpleMode.rig.connected');
      return { ...entry, dot: 'bg-status-ok', detail };
    }
    // Before the first event history the states are not known, which is no "not connected"
    return store.eventHistoryBaselineKnown
      ? { ...entry, dot: 'bg-status-danger', detail: t('components.simpleMode.rig.notConnected') }
      : { ...entry, dot: 'bg-content-faint', detail: t('components.deviceProfile.checking') };
  })
);
</script>
