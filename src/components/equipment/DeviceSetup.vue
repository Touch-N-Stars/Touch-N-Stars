<template>
  <!-- One device of the equipment page: its state with the button to connect, which device it is
       and how it is reached. -->
  <div class="flex flex-col gap-4" :data-testid="`device-setup-${apiName}`">
    <div class="tns-card flex flex-col gap-3">
      <div class="flex items-center gap-2" role="status">
        <span class="tns-dot h-2.5! w-2.5!" :class="isConnected ? 'bg-status-ok' : dot"></span>
        <span class="min-w-0 flex-1 text-sm text-content break-words">{{ stateText }}</span>
      </div>

      <DeviceProblemCard
        v-if="problem && !isConnected"
        :apiAction="apiAction"
        :deviceName="deviceName"
        :offerDriver="offerDriver"
        :configurable="hasSettings"
        :busy="isConnecting || isScanning || disableConnect"
        @retry="connect"
        @ports="showPortOverview = true"
        @driver="showDriverFinder = true"
        @settings="showSettings"
      />

      <p v-if="!isConnected && disableConnect" class="text-sm text-status-warn">
        {{ disableConnectMessage }}
      </p>
      <!-- The problem card has the button to try again -->
      <button
        v-if="connecting && store.isPINS && !settling"
        type="button"
        class="tns-btn-secondary"
        data-testid="device-cancel"
        @click="cancelConnect"
      >
        <Spinner size="sm" />
        {{ $t('common.cancel') }}
      </button>
      <button
        v-else-if="isConnected"
        type="button"
        class="tns-btn-secondary"
        :disabled="isToggleCon"
        data-testid="device-disconnect"
        @click="toggleConnection"
      >
        {{ $t('components.selectDevices.disconnect') }}
      </button>
      <button
        v-else-if="!problem"
        type="button"
        :class="lead ? 'tns-btn-primary' : 'tns-btn-secondary'"
        :disabled="
          connecting ||
          isConnecting ||
          isScanning ||
          disableConnect ||
          isNoDevice(selectedDeviceObj)
        "
        data-testid="device-connect"
        @click="connect"
      >
        <Spinner v-if="connecting" size="sm" />
        {{ connecting ? $t('common.connecting') : $t('components.selectDevices.connect') }}
      </button>

      <router-link v-if="isConnected && page" :to="page" class="tns-btn-secondary">
        {{ $t('components.equipmentPage.openPage', { device: deviceName }) }}
      </router-link>
    </div>

    <div class="tns-card flex flex-col gap-3">
      <div class="flex flex-col gap-1">
        <label class="tns-label" for="deviceSelect">
          {{ $t('components.equipmentPage.device') }}
        </label>
        <DeviceSelect
          id="deviceSelect"
          class="w-full min-w-0"
          :value="selectedDevice"
          :listed="isSelectedDeviceInList"
          :devices="displayDevices"
          :groups="offerIndiSetup ? groupedDevices : null"
          :disabled="isConnected || connecting"
          @pick="selectDevice"
        />
        <span v-if="error" class="text-xs text-status-danger" role="alert">
          {{ $t('components.equipmentPage.failed') }}
        </span>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="tns-btn-secondary w-auto! grow"
          :disabled="isScanning || isConnected || connecting"
          data-testid="device-rescan"
          @click="rescanDevices"
        >
          <Spinner v-if="isScanning" size="sm" />
          {{ $t('components.selectDevices.rescan') }}
        </button>
        <button
          v-if="offerIndiSetup"
          type="button"
          class="tns-btn-secondary w-auto! grow"
          :disabled="isConnected || connecting"
          data-testid="device-indi-setup"
          @click="showIndiSetup = true"
        >
          {{ $t('components.indiSetup.option') }}
        </button>
      </div>
    </div>

    <div v-if="hasSettings" ref="settingsBox">
      <DeviceConnectionSettings
        ref="settings"
        :apiAction="apiAction"
        :device="selectedDeviceObj"
        :isConnected="isConnected"
      />
    </div>

    <SerialPortOverviewDialog
      :show="showPortOverview"
      :focusAction="apiAction"
      @close="showPortOverview = false"
    />
    <DriverFinderDialog
      v-if="offerDriver"
      :show="showDriverFinder"
      :apiAction="apiAction"
      :deviceName="deviceName"
      :connected="isConnected"
      @close="showDriverFinder = false"
    />
    <IndiSetupDialog
      v-if="offerIndiSetup"
      :show="showIndiSetup"
      :apiAction="apiAction"
      :deviceName="deviceName"
      :isConnected="isConnected"
      :alwaysEnableConfig="chooserProps.alwaysEnableConfig"
      :configDeviceIds="chooserProps.configDeviceIds"
      @close="showIndiSetup = false"
      @open-config="onIndiSetupOpenConfig"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import DeviceConnectionSettings from '@/components/equipment/DeviceConnectionSettings.vue';
import DeviceProblemCard from '@/components/equipment/DeviceProblemCard.vue';
import DeviceSelect from '@/components/equipment/DeviceSelect.vue';
import DriverFinderDialog from '@/components/equipment/DriverFinderDialog.vue';
import IndiSetupDialog from '@/components/equipment/IndiSetupDialog.vue';
import SerialPortOverviewDialog from '@/components/equipment/serialPorts/SerialPortOverviewDialog.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useConnectSettling } from '@/composables/useConnectSettling';
import { useDeviceChooser } from '@/composables/useDeviceChooser';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { apiStore } from '@/store/store';
import {
  ONSTEPX_ID,
  connectionPanels,
  isNoDevice,
  needsWeatherApiKey,
} from '@/utils/deviceConnectionPanels';
import { DEVICES } from '@/utils/deviceSheets';
import { slotForApiName, slotNameKey } from '@/utils/deviceSlots';
import { DEVICE_MAP } from '@/utils/equipmentDevices';

const props = defineProps({
  /** apiName of the slot, see deviceSlots.js. Give the component a key of it. */
  apiName: { type: String, required: true },
  /** Whether connecting this device is the main action in view */
  lead: { type: Boolean, default: false },
});

const { t } = useI18n();
const store = apiStore();
const problemStore = useDeviceProblemStore();
const { connectBlockers } = useEquipmentConnection();

const { apiAction, infoKey } = slotForApiName(props.apiName);
const { section, idKey } = DEVICE_MAP[apiAction];
const page = DEVICES.find((device) => device.apiName === props.apiName)?.to;

const deviceName = computed(() => t(slotNameKey(apiAction)));
const isConnected = computed(() => Boolean(store[infoKey].Connected));
const disableConnectMessage = computed(() =>
  connectBlockers(props.apiName)
    .map((key) => t(key))
    .join(' ')
);
const disableConnect = computed(() => Boolean(disableConnectMessage.value));

const pickedName = ref('');
const chooserProps = reactive({
  apiAction,
  deviceName,
  isConnected,
  defaultDeviceId: computed(() => store.profileInfo?.[section]?.[idKey]),
  alwaysEnableConfig: computed(
    () => apiAction === 'guiderAction' || needsWeatherApiKey({ DisplayName: pickedName.value })
  ),
  configDeviceIds: [ONSTEPX_ID],
  driverHelp: true,
});

const {
  displayDevices,
  groupedDevices,
  selectedDevice,
  selectedDeviceObj,
  isSelectedDeviceInList,
  selectDevice,
  error,
  problem,
  isConnecting,
  isScanning,
  isToggleCon,
  recovering,
  configurable,
  rescanDevices,
  toggleConnection,
  cancelConnect,
  offerDriver,
  offerIndiSetup,
  showDriverFinder,
  showIndiSetup,
  showPortOverview,
  onIndiSetupOpenConfig,
} = useDeviceChooser(chooserProps, (event, payload) => {
  if (event === 'deviceSelected') pickedName.value = payload;
  else showSettings();
});

const { settling, settle } = useConnectSettling(() => isConnected.value);
// Also an attempt that was started in the list or by "connect all"
const connecting = computed(
  () => !isConnected.value && (settling.value || problemStore.isAttemptRunning(apiAction))
);

const dot = computed(() => (problem.value ? 'bg-status-warn' : 'bg-content-faint'));
const stateText = computed(() => {
  if (recovering.value === 'indi') return t('components.selectDevices.reloadingDriver');
  if (recovering.value) return t('components.selectDevices.searchingDevice');
  if (connecting.value) return t('common.connecting');
  if (isConnected.value) return t('components.simpleMode.rig.connected');
  return store.eventHistoryBaselineKnown
    ? t('components.simpleMode.rig.notConnected')
    : t('components.deviceProfile.checking');
});

const settings = ref(null);
const settingsBox = ref(null);
const hasSettings = computed(
  () =>
    store.isPINS &&
    configurable.value &&
    connectionPanels(apiAction, selectedDeviceObj.value).length > 0
);
async function showSettings() {
  await nextTick();
  settingsBox.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function connect() {
  if (!((await settings.value?.saveBeforeConnect()) ?? true)) return;
  if (await toggleConnection()) settle();
}
</script>
