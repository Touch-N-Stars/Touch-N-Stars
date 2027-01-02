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
        <DeviceSelect
          id="deviceSelect"
          class="w-full min-w-0"
          :class="{ 'basis-full': labeledConnect }"
          :value="selectedDevice"
          :listed="isSelectedDeviceInList"
          :devices="displayDevices"
          :groups="offerIndiSetup ? groupedDevices : null"
          setupEntry
          :disabled="isConnected"
          @pick="selectDevice"
          @setup="showIndiSetup = true"
        />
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
                  ? (showDisableModal = true)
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
      <DeviceProblemCard
        v-if="problem && !isConnected"
        :apiAction="apiAction"
        :deviceName="deviceName"
        :offerDriver="offerDriver"
        :configurable="store.isPINS && !hideConfig && !configDisabled"
        :busy="isConnecting || isScanning || (disableConnect && Boolean(disableConnectMessage))"
        @retry="toggleConnection"
        @ports="showPortOverview = true"
        @driver="showDriverFinder = true"
        @settings="configDevice"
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
import { computed, ref } from 'vue';
import Modal from '@/components/helpers/Modal.vue';
import {
  ArrowPathIcon,
  LinkIcon,
  LinkSlashIcon,
  Cog6ToothIcon,
  InformationCircleIcon,
  XCircleIcon,
} from '@heroicons/vue/24/outline';
import DeviceProblemCard from '@/components/equipment/DeviceProblemCard.vue';
import DeviceSelect from '@/components/equipment/DeviceSelect.vue';
import DriverFinderDialog from '@/components/equipment/DriverFinderDialog.vue';
import IndiSetupDialog from '@/components/equipment/IndiSetupDialog.vue';
import SerialPortOverviewDialog from '@/components/equipment/serialPorts/SerialPortOverviewDialog.vue';
import { useDeviceChooser } from '@/composables/useDeviceChooser';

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
  // Off where a driver finder stands next to the row already (setup assistant)
  driverHelp: { type: Boolean, default: true },
});
const emit = defineEmits(['openConfig', 'deviceSelected']);

const {
  store,
  connectLabel,
  displayDevices,
  groupedDevices,
  selectedDevice,
  isSelectedDeviceInList,
  selectDevice,
  error,
  problem,
  isConnecting,
  isScanning,
  isToggleCon,
  recovering,
  configDisabled,
  configDevice,
  rescanDevices,
  toggleConnection,
  cancelConnect,
  offerDriver,
  offerIndiSetup,
  showDriverFinder,
  showIndiSetup,
  showPortOverview,
  onIndiSetupOpenConfig,
} = useDeviceChooser(props, emit);

const showDisableModal = ref(false);
const borderClass = computed(() => {
  if (error.value) return 'border-status-danger error-glow';
  if (props.isConnected) return 'border-status-ok connected-glow';
  return problem.value ? 'border-status-warn' : 'border-line-strong';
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
