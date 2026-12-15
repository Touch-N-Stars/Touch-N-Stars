<template>
  <div
    :class="borderClass"
    class="flex flex-col sm:flex-row border p-2 rounded-control h-full gap-2 sm:items-center transition-all duration-300"
  >
    <label class="text-sm sm:w-36 shrink-0" for="deviceSelect">{{ deviceName }}:</label>
    <div class="flex flex-col gap-1 w-full">
      <!-- With a spelled-out connect button the row is too narrow on a phone: the device name
           shrank to a few letters. The buttons then wrap below the select. -->
      <div class="flex gap-2 items-center w-full" :class="{ 'flex-wrap': labeledConnect }">
        <!-- Not v-model: the INDI setup entry must open its dialog without ever becoming the
             selection, so the change handler decides what to keep. -->
        <select
          id="deviceSelect"
          ref="selectEl"
          class="w-full tns-select min-w-0"
          :class="{ 'basis-full': labeledConnect }"
          :value="selectedDevice"
          :disabled="isConnected"
          @change="onSelectChange"
        >
          <!-- Placeholder for a selection that is not (yet) in the fetched list, e.g. while
             the list is still empty after a backend restart. Hidden once the list contains
             it, otherwise the device would show up twice. -->
          <option v-if="!isSelectedDeviceInList" disabled>{{ selectedDevice }}</option>
          <!-- PINS: native devices and INDI devices in groups of their own, so it is visible
               which is which, and the INDI setup as the last entry. -->
          <template v-if="offerIndiSetup">
            <optgroup
              v-if="groupedDevices.devices.length"
              :label="$t('components.indiSetup.groupDevices')"
            >
              <option
                v-for="device in groupedDevices.devices"
                :key="device.DisplayName"
                :value="String(device.DisplayName)"
              >
                {{ device.displayLabel }}
              </option>
            </optgroup>
            <optgroup v-if="groupedDevices.indi.length" label="INDI">
              <option
                v-for="device in groupedDevices.indi"
                :key="device.DisplayName"
                :value="String(device.DisplayName)"
              >
                {{ device.displayLabel }}
              </option>
            </optgroup>
            <optgroup :label="$t('components.indiSetup.groupSetup')">
              <option :value="INDI_SETUP_OPTION">{{ $t('components.indiSetup.option') }}</option>
            </optgroup>
          </template>
          <template v-else>
            <option
              v-for="device in displayDevices"
              :key="device.DisplayName"
              :value="String(device.DisplayName)"
            >
              {{ device.displayLabel }}
            </option>
          </template>
        </select>
        <div class="flex shrink-0 gap-1">
          <button
            v-if="store.isPINS && !props.hideConfig"
            :aria-label="$t('components.selectDevices.configure')"
            :title="$t('components.selectDevices.configure')"
            @click="configDevice"
            :disabled="configDisabled"
            class="flex justify-center items-center w-10 h-10 border border-line-strong bg-surface-3 text-content rounded-control hover:bg-surface-2 disabled:opacity-70"
          >
            <Cog6ToothIcon class="w-6 h-6" :class="{ 'text-content-faint': configDisabled }" />
          </button>
          <button
            :aria-label="$t('components.selectDevices.rescan')"
            :title="$t('components.selectDevices.rescan')"
            @click="rescanDevices"
            :disabled="isScanning || isConnected"
            class="flex justify-center items-center w-10 h-10 border border-line-strong bg-surface-3 text-content rounded-control hover:bg-surface-2 disabled:opacity-70"
          >
            <ArrowPathIcon class="w-6 h-6" :class="{ 'text-status-ok spin': isScanning }" />
          </button>
          <button
            @click="
              isToggleCon && store.isPINS
                ? cancelConnect()
                : disableConnect && disableConnectMessage
                  ? openDisableInfo()
                  : toggleConnection()
            "
            :disabled="isToggleCon && !store.isPINS"
            :aria-label="connectLabel"
            :title="connectLabel"
            class="flex justify-center items-center h-10 border border-line-strong bg-surface-3 text-content rounded-control hover:bg-surface-2 disabled:opacity-30"
            :class="labeledConnect ? 'gap-2 px-3 text-sm' : 'w-10'"
          >
            <XCircleIcon v-if="isToggleCon && store.isPINS" class="w-6 h-6 text-status-warn" />
            <InformationCircleIcon
              v-else-if="disableConnect && disableConnectMessage"
              class="w-6 h-6 text-status-warn"
            />
            <LinkIcon v-else-if="!isConnected" class="w-6 h-6" />
            <LinkSlashIcon v-else class="w-6 h-6 text-status-danger" />
            <span v-if="labeledConnect">{{ connectLabel }}</span>
          </button>
        </div>
      </div>
      <span v-if="recovering" class="text-xs text-content-faint">
        {{
          recovering === 'indi'
            ? $t('components.selectDevices.reloadingDriver')
            : $t('components.selectDevices.searchingDevice')
        }}
      </span>
      <!-- A failed connect of a device that can sit on a serial port: often the wrong port. -->
      <template v-if="connectFailed && !isConnected && offerPortCheck">
        <p class="text-xs text-status-danger">
          {{ $t('components.serialPorts.connectFailedHint') }}
        </p>
        <button
          class="tns-btn-ghost self-start min-h-touch px-2! text-xs! text-accent"
          data-testid="serial-port-check"
          @click="showPortOverview = true"
        >
          {{ $t('components.serialPorts.check') }}
        </button>
      </template>
    </div>

    <SerialPortOverviewDialog
      v-if="offerPortCheck"
      :show="showPortOverview"
      @close="showPortOverview = false"
    />

    <IndiSetupDialog
      v-if="offerIndiSetup"
      :show="showIndiSetup"
      :apiAction="apiAction"
      :deviceName="deviceName"
      :isConnected="isConnected"
      :alwaysEnableConfig="alwaysEnableConfig"
      :configDeviceIds="configDeviceIds"
      @close="showIndiSetup = false"
      @open-config="onIndiSetupOpenConfig"
    />

    <!-- Disable Info Modal: also opens from the setup wizard, hence the raised layer -->
    <Modal
      :show="showDisableModal"
      zIndex="z-overlay-modal"
      maxWidth="max-w-xl"
      @close="showDisableModal = false"
    >
      <template #header>
        <h2 class="text-xl font-bold">Info</h2>
      </template>
      <template #body>
        <p>{{ disableConnectMessage }}</p>
      </template>
    </Modal>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch, computed } from 'vue';
import apiService from '@/services/apiService';
import Modal from '@/components/helpers/Modal.vue';
import {
  ArrowPathIcon,
  LinkIcon,
  LinkSlashIcon,
  Cog6ToothIcon,
  InformationCircleIcon,
  XCircleIcon,
} from '@heroicons/vue/24/outline';
import IndiSetupDialog from '@/components/equipment/IndiSetupDialog.vue';
import SerialPortOverviewDialog from '@/components/equipment/serialPorts/SerialPortOverviewDialog.vue';
import { useSerialPortCheck } from '@/composables/useSerialPortOverview';
import { useEquipmentStore } from '@/store/equipmentStore';
import { useI18n } from 'vue-i18n';
import {
  DEVICE_MAP,
  getIndiDriver,
  isOfflineDevice,
  setProfileDevice,
} from '@/utils/equipmentDevices';
import { cancelDeviceConnect, connectDevice } from '@/utils/deviceConnection';
import { INDI_SETUP_OPTION, groupDeviceOptions } from '@/utils/indiSetup';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { isAppBackgrounded } from '@/utils/appLifecycle';

const equipmentStore = useEquipmentStore();
const store = apiStore();
const { t } = useI18n();

const props = defineProps({
  apiAction: { type: String, required: true },
  defaultDeviceId: { type: String, default: '?' },
  deviceName: { type: String, default: 'Gerät' },
  isConnected: { type: Boolean, required: true },
  disableConnect: { type: Boolean, default: false },
  disableConnectMessage: { type: String, default: '' },
  alwaysEnableConfig: { type: Boolean, default: false },
  // For a device without a setup dialog of its own: no cog that would do nothing or configure
  // another device.
  hideConfig: { type: Boolean, default: false },
  // Device ids whose settings live in Touch'N'Stars itself, so the cog is enabled for them even
  // when the driver has no setup dialog (e.g. pins' native OnStepX driver)
  configDeviceIds: { type: Array, default: () => [] },
  // Spells out "Connect" / "Disconnect" next to the chain icon (setup assistant), where an
  // unlabelled chain link left beginners guessing.
  labeledConnect: { type: Boolean, default: false },
});

const connectLabel = computed(() => {
  if (isToggleCon.value && store.isPINS) return t('common.cancel');
  if (props.disableConnect && props.disableConnectMessage) {
    return t('components.selectDevices.whyNotConnect');
  }
  return props.isConnected
    ? t('components.selectDevices.disconnect')
    : t('components.selectDevices.connect');
});

const devices = ref([]);
const selectedDevice = ref('');
const error = ref(false);
const isScanning = ref(false);
const isToggleCon = ref(false);
// 'indi' while an OFFLINE device's INDI driver restarts, 'rescan' while it is searched again
const recovering = ref(null);
const borderClass = ref('border-line-strong');
const showDisableModal = ref(false);
// Set by a failed connect only, not by a failed device list: that one is no port problem.
const connectFailed = ref(false);
const showPortOverview = ref(false);
const offerPortCheck = useSerialPortCheck(() => props.apiAction);

// After a backend restart App.vue remounts this page in the very tick isBackendReachable
// flips to true, while PINS is still enumerating drivers. When the fast retry budget in
// getDevices() is not enough, keep refetching in the background until a non-empty list
// arrives instead of leaving the select empty until the user navigates away and back.
const EMPTY_RETRY_DELAY_MS = 10000;
let emptyRetryTimer = null;
// Several triggers can overlap (mount, reloadTrigger, reachability watcher, background
// timer, rescan button); an older chain must not overwrite a newer list.
let fetchGeneration = 0;

function cancelEmptyRetry() {
  if (emptyRetryTimer) {
    clearTimeout(emptyRetryTimer);
    emptyRetryTimer = null;
  }
}

function scheduleEmptyRetry() {
  cancelEmptyRetry();
  emptyRetryTimer = setTimeout(() => {
    emptyRetryTimer = null;
    // Do not fire into a dead backend; the reachability watcher refetches as soon as it
    // comes back. A backgrounded app just waits for the next round.
    if (!store.isBackendReachable || isAppBackgrounded.value) {
      scheduleEmptyRetry();
      return;
    }
    getDevices();
  }, EMPTY_RETRY_DELAY_MS);
}

function openDisableInfo() {
  showDisableModal.value = true;
}

const selectedDeviceObj = computed(() =>
  devices.value.find((d) => d.DisplayName === selectedDevice.value)
);

// An OFFLINE INDI entry reports no setup dialog, yet its port lives in the profile and is often
// the very reason it cannot connect: without the cog the port could not be changed anywhere.
const offlineIndiDevice = computed(() => {
  return isOfflineDevice(selectedDeviceObj.value) && Boolean(getIndiDriver(props.apiAction));
});

const configDisabled = computed(
  () =>
    isScanning.value ||
    props.isConnected ||
    !(
      props.alwaysEnableConfig ||
      selectedDeviceObj.value?.HasSetupDialog ||
      offlineIndiDevice.value ||
      props.configDeviceIds.includes(selectedDeviceObj.value?.Id)
    )
);

const displayDevices = computed(() => {
  if (props.apiAction !== 'focusAction') {
    return devices.value.map((d) => ({ ...d, displayLabel: d.DisplayName }));
  }
  return devices.value.map((d) => ({
    ...d,
    displayLabel:
      d.DisplayName === 'MyFocuserPro2 (INDI)' ? 'Gemini / MyFocuserPro2' : d.DisplayName,
  }));
});

// INDI drivers only exist on PINS, and the guider is never INDI-driven.
const offerIndiSetup = computed(() => store.isPINS && Boolean(DEVICE_MAP[props.apiAction]?.indi));
const groupedDevices = computed(() => groupDeviceOptions(displayDevices.value));
const showIndiSetup = ref(false);
const selectEl = ref(null);

// Without v-model the browser alone decides what the select shows when its options are
// replaced (the placeholder going away, a refetched list) - usually the first entry. Put it
// back on the selection after every such render.
watch(
  [selectedDevice, displayDevices, offerIndiSetup],
  () => {
    if (selectEl.value && selectEl.value.value !== selectedDevice.value) {
      selectEl.value.value = selectedDevice.value;
    }
  },
  { flush: 'post' }
);

// Compared against the rendered option values, not the raw device objects.
const isSelectedDeviceInList = computed(() =>
  displayDevices.value.some((d) => String(d.DisplayName) === selectedDevice.value)
);

// API call with a dynamic `apiAction`, retrying while the backend is still starting up.
async function getDevices(maxRetries = 3, delayMs = 2000) {
  if (!props.apiAction) {
    console.error('apiAction is not defined');
    return;
  }

  const apiName = props.apiAction.replace('Action', '');
  const generation = ++fetchGeneration;
  const isStale = () => generation !== fetchGeneration;

  cancelEmptyRetry();

  // On a cold start this component mounts before the port handshake in the store has
  // finished. Firing now would only produce ':null/v2/api/...' URLs and burn the first of
  // the three fast retries; the apiPort watcher refetches as soon as the port is known.
  if (!store.apiPort) {
    scheduleEmptyRetry();
    return;
  }

  error.value = false;
  isScanning.value = true;

  try {
    for (let retryCount = 0; ; retryCount++) {
      let reason = null;
      let isEmptyResult = false;

      try {
        if (!apiService[props.apiAction]) {
          throw new Error(`Invalid API method: ${props.apiAction}`);
        }
        const response = await apiService[props.apiAction]('list-devices');
        if (isStale()) return;

        if (response.Error) {
          reason = `API Error: ${response.Error}`;
        } else if (!Array.isArray(response.Response)) {
          reason = `Faulty API response: ${JSON.stringify(response)}`;
        } else if (response.Response.length === 0) {
          // An empty array can mean the backend has not finished scanning yet.
          devices.value = response.Response;
          reason = 'Empty device list';
          isEmptyResult = true;
        } else {
          devices.value = response.Response;
          updateBorderClass();
          return;
        }
      } catch (err) {
        if (isStale()) return;
        reason = `Error: ${err.message}`;
      }

      // Retry: the backend may not be fully initialized yet.
      if (retryCount < maxRetries) {
        console.warn(
          `[${apiName}] ${reason}, retrying in ${delayMs}ms... (${retryCount + 1}/${maxRetries})`
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        if (isStale()) return;
        continue;
      }

      // Fast budget exhausted: keep retrying in the background instead of leaving the
      // list permanently empty.
      console.warn(`[${apiName}] ${reason}, retrying in ${EMPTY_RETRY_DELAY_MS}ms...`);
      error.value = !isEmptyResult;
      updateBorderClass();
      scheduleEmptyRetry();
      return;
    }
  } finally {
    if (!isStale()) {
      isScanning.value = false;
    }
  }
}

const emit = defineEmits(['openConfig', 'deviceSelected']);

async function configDevice() {
  emit('openConfig', {
    deviceName: props.deviceName,
    apiAction: props.apiAction,
    selectedDeviceDisplayName: selectedDevice.value,
    selectedDeviceObj: selectedDeviceObj.value,
  });
}

async function rescanDevices() {
  if (!props.apiAction) {
    console.error('apiAction is not defined');
    return;
  }

  const generation = ++fetchGeneration;
  const isStale = () => generation !== fetchGeneration;

  cancelEmptyRetry();
  error.value = false;
  console.log('scan');
  isScanning.value = true;
  try {
    if (!apiService[props.apiAction]) {
      throw new Error(`Invalid API method: ${props.apiAction}`);
    }
    const response = await apiService[props.apiAction]('rescan');
    console.log(response);
    if (isStale()) return;

    if (response.Error) {
      error.value = true;
      console.error('API Error:', response.Error);
      // A rescan right after a restart can hit a backend that is still starting up.
      scheduleEmptyRetry();
      return;
    }

    if (Array.isArray(response.Response)) {
      devices.value = response.Response;
      if (response.Response.length === 0) {
        scheduleEmptyRetry();
      }
    } else {
      error.value = true;
      console.error('Faulty API response:', response);
      scheduleEmptyRetry();
    }
  } catch (err) {
    if (isStale()) return;
    error.value = true;
    console.error('Error:', err);
    scheduleEmptyRetry();
  } finally {
    if (!isStale()) {
      isScanning.value = false;
      updateBorderClass();
    }
  }
}

async function toggleConnection() {
  error.value = false;
  connectFailed.value = false;
  isToggleCon.value = true;

  const deviceId = getDeviceId(selectedDevice.value);

  try {
    if (props.isConnected) {
      console.log('disconnect');
      const response = await apiService[props.apiAction]('disconnect');
      if (deviceId == 'PHD2_Single') {
        try {
          await apiService.setPHD2StopGuiding();
        } catch (_) {
          /* not guiding */
        }
        await apiService.disconnectPHD2Equipment();
        await apiService.disconnectPHD2();
      }
      console.log('response', response);
    } else {
      const result = await connectDevice(props.apiAction, selectedDeviceObj.value, {
        t,
        refreshDevices: async () => {
          await getDevices();
          return devices.value;
        },
        onRecovering: (kind) => (recovering.value = kind),
      });
      if (result.status === 'notFound') {
        useToastStore().showToast({
          type: 'error',
          title: t('components.selectDevices.deviceNotFound'),
          message: t(
            result.indi
              ? 'components.selectDevices.deviceNotFoundMessage'
              : 'components.selectDevices.deviceUnreachableMessage',
            { device: result.device.DisplayName }
          ),
        });
        error.value = true;
        connectFailed.value = true;
        return;
      }
      // The filter wheel redirect and the OFFLINE reload can swap the device for another entry.
      if (devices.value.some((d) => d.DisplayName === result.device?.DisplayName)) {
        selectedDevice.value = result.device.DisplayName;
      }
    }
  } catch (err) {
    error.value = true;
    // Only a failed connect: a failed disconnect is no port problem.
    connectFailed.value = !props.isConnected;
    console.error('Error connect device: ', err);
  } finally {
    isToggleCon.value = false;
    updateBorderClass();
  }
}

async function cancelConnect() {
  try {
    await cancelDeviceConnect(props.apiAction);
  } catch (err) {
    console.error('Error cancelling connect: ', err);
  }
}

function updateBorderClass() {
  if (error.value) {
    borderClass.value = 'border-status-danger error-glow';
  } else if (props.isConnected) {
    borderClass.value = 'border-status-ok connected-glow';
  } else {
    borderClass.value = 'border-line-strong';
  }
}

function getDeviceName(deviceId) {
  const device = devices.value.find((d) => String(d.Id) === String(deviceId));
  return device ? device.DisplayName : '';
}

function getDeviceId(deviceName) {
  const device = devices.value.find((d) => d.DisplayName === deviceName);
  return device ? String(device.Id) : '';
}

function onSelectChange(event) {
  const value = event.target.value;
  if (value === INDI_SETUP_OPTION) {
    // Put the select back on the device it showed: the entry is an action, not a device.
    event.target.value = selectedDevice.value;
    showIndiSetup.value = true;
    return;
  }
  selectedDevice.value = value;
  onDeviceSelected();
}

// A failed connect in the INDI dialog offers the device settings behind the cog; the host page
// opens them for the device the dialog found, which the select may not show yet.
function onIndiSetupOpenConfig(device) {
  showIndiSetup.value = false;
  emit('openConfig', {
    deviceName: props.deviceName,
    apiAction: props.apiAction,
    selectedDeviceDisplayName: device?.DisplayName ?? selectedDevice.value,
    selectedDeviceObj: device ?? selectedDeviceObj.value,
  });
}

// Bound to the select's change event rather than a watcher on selectedDevice: that watcher
// also fires for the programmatic resets from the profile and would write them straight
// back. Without persisting here the pick would only live in this component and the next
// device list refresh would overwrite it — which is what made 'No device' unselectable.
async function onDeviceSelected() {
  const deviceId = getDeviceId(selectedDevice.value);
  if (!deviceId) return;

  error.value = false;
  try {
    await setProfileDevice(props.apiAction, deviceId);
  } catch (err) {
    error.value = true;
    console.error('Error selecting device: ', err);
  } finally {
    updateBorderClass();
  }
}

watch(
  () => props.isConnected,
  () => {
    console.log('isConnected', props.deviceName);
    isToggleCon.value = false;
    updateBorderClass();
  }
);
watch([() => props.defaultDeviceId, devices], ([newDeviceId]) => {
  if (!newDeviceId || newDeviceId === '?') return;
  const name = getDeviceName(newDeviceId);
  if (name) {
    selectedDevice.value = name;
    updateBorderClass();
  }
});
watch(selectedDevice, (newValue) => {
  emit('deviceSelected', newValue);
});

watch(
  () => equipmentStore.rescanTrigger[props.apiAction.replace('Action', '')],
  (newValue, oldValue) => {
    if (newValue > 0 && newValue !== oldValue) {
      rescanDevices();
    }
  }
);
watch(
  () => equipmentStore.reloadTrigger,
  async (newValue, oldValue) => {
    if (newValue > 0 && newValue !== oldValue) {
      await getDevices();
      // Keep the current selection when the reload came back empty; the devices watcher
      // resolves it once a background retry delivers the list.
      const name = getDeviceName(props.defaultDeviceId);
      if (name) {
        selectedDevice.value = name;
      }
      updateBorderClass();
    }
  }
);

// A short outage does not always unmount this page (the reconnect overlay is debounced and
// skipped on /settings), so the list would stay stale without this.
watch(
  () => store.isBackendReachable,
  (reachable) => {
    if (reachable) {
      getDevices();
    }
  }
);

// The port handshake usually completes in well under a second, so waiting for the 10s
// background retry after a skipped cold-start fetch would be needlessly slow.
watch(
  () => store.apiPort,
  (port) => {
    if (port) {
      getDevices();
    }
  }
);

onMounted(async () => {
  await getDevices();
  selectedDevice.value = props.defaultDeviceId;
  selectedDevice.value = getDeviceName(selectedDevice.value);
  updateBorderClass();
});

onBeforeUnmount(() => {
  // Invalidate any in-flight retry chain so it stops firing requests after unmount.
  fetchGeneration++;
  cancelEmptyRetry();
});
</script>

<style scoped>
@keyframes error-glow {
  0% {
    box-shadow: 0 0 10px rgba(255, 0, 0, 0.5);
  }
  50% {
    box-shadow: 0 0 20px rgba(255, 0, 0, 0.8);
  }
  100% {
    box-shadow: 0 0 10px rgba(255, 0, 0, 0.5);
  }
}

.error-glow {
  animation: error-glow 1.5s infinite alternate;
}

.warning-glow {
  box-shadow: 0 0 6px rgba(245, 91, 2, 0.925);
}
.connected-glow {
  box-shadow: 0 0 6px rgba(34, 197, 94, 0.6);
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
