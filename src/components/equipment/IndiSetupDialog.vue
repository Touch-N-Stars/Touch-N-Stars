<template>
  <!-- Raised layer: the device dropdown also lives in the full-screen setup wizard -->
  <Modal
    :show="show"
    zIndex="z-overlay-modal"
    maxWidth="max-w-lg"
    bodyMaxHeight="max-h-[70vh]"
    :disableClose="busy"
    :closeOnBackdropClick="!busy"
    @close="close"
  >
    <template #header>
      <h2 class="text-xl font-semibold">
        {{ t('components.indiSetup.title', { device: deviceName }) }}
      </h2>
    </template>

    <template #body>
      <div class="flex flex-col gap-3" data-testid="indi-setup-dialog">
        <p
          v-if="isConnected"
          class="rounded-control border border-status-warn/40 bg-status-warn/10 p-3 text-sm text-content"
        >
          {{ t('components.deviceDriverFinder.disconnectFirst') }}
        </p>

        <!-- 1. Pick a driver -->
        <template v-if="phase === 'choose'">
          <p class="text-sm text-content-muted">{{ t('components.indiSetup.intro') }}</p>
          <p v-if="currentDriver" class="text-sm text-content-muted">
            {{ t('components.indiSetup.replaces', { driver: currentDriverLabel }) }}
          </p>

          <IndiSetupCheck @rescanned="loadDrivers" />

          <!-- The brand and mount finders go from the hardware to the driver; a shortcut, the
               plain list below stays the way for everything they do not know. -->
          <DriverFinderToggle v-if="brandType || isMount" :label="finderLabel">
            <MountDriverFinder
              v-if="isMount"
              :showFallback="false"
              @busy="finderBusy = $event"
              @applied="onFinderApplied"
            />
            <BrandDriverFinder
              v-else
              :deviceType="brandType"
              :apiAction="apiAction"
              :connected="isConnected"
              @busy="finderBusy = $event"
              @applied="onFinderApplied"
            />
          </DriverFinderToggle>

          <label class="flex flex-col gap-1">
            <span class="tns-label">{{ t('components.indiSetup.searchLabel') }}</span>
            <input
              v-model="query"
              type="search"
              class="tns-input"
              :placeholder="t('components.indiSetup.searchPlaceholder')"
              :disabled="loadingDrivers || isConnected"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
            />
          </label>

          <div v-if="loadingDrivers" class="flex items-center gap-2 text-sm text-content-muted">
            <Spinner size="sm" />{{ t('components.setupWizard.driver.loading') }}
          </div>
          <template v-else-if="listError">
            <p class="text-sm text-status-danger break-words">{{ listError }}</p>
            <button type="button" class="tns-btn-secondary" @click="loadDrivers">
              {{ t('components.indiSetup.retryList') }}
            </button>
          </template>
          <ul v-else class="flex flex-col gap-1" data-testid="indi-driver-list">
            <li v-if="currentDriver && !query">
              <button
                type="button"
                class="flex w-full min-h-touch items-center gap-3 rounded-control border border-line px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-50"
                :disabled="isConnected"
                @click="applyDriver('None')"
              >
                <span class="flex-1 text-sm text-content">
                  {{ t('components.indiSetup.noDriver') }}
                </span>
              </button>
            </li>
            <li v-for="(driver, index) in filteredDrivers" :key="driver.Name">
              <span
                v-if="
                  isUntypedIndiDriver(driver) && !isUntypedIndiDriver(filteredDrivers[index - 1])
                "
                class="tns-label mt-2 mb-1 block"
                >{{ t('components.indiSetup.otherDrivers') }}</span
              >
              <button
                type="button"
                class="flex w-full min-h-touch items-center gap-3 rounded-control border px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-50"
                :class="driver.Name === currentDriver ? 'border-accent' : 'border-line'"
                :disabled="isConnected || isMissingIndiDriver(driver)"
                @click="applyDriver(driver.Name)"
              >
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="text-sm text-content break-words">{{
                    indiDriverLabel(driver)
                  }}</span>
                  <span class="text-xs text-content-faint break-all">{{ driver.Name }}</span>
                </span>
                <span
                  v-if="driver.Detected || isMissingIndiDriver(driver)"
                  class="shrink-0 rounded-chip px-2 py-0.5 text-xs text-content"
                  :class="driver.Detected ? 'bg-status-ok/20' : 'bg-status-warn/20'"
                >
                  {{
                    t(`components.indiSetup.${driver.Detected ? 'detected' : 'driverNotInstalled'}`)
                  }}
                </span>
                <CheckIcon
                  v-if="driver.Name === currentDriver"
                  class="h-5 w-5 shrink-0 text-accent"
                  :aria-label="t('components.indiSetup.current')"
                />
              </button>
            </li>
            <li
              v-if="filteredDrivers.length === 0"
              class="px-1 py-2 text-sm text-content-muted"
              data-testid="indi-driver-empty"
            >
              {{ t('components.indiSetup.noMatch') }}
            </li>
          </ul>

          <Indi3rdpartyInstallPanel
            v-if="!isConnected"
            :search-seed="installSeed"
            label-prefix="components.indiSetup"
            @installed="loadDrivers"
          />
        </template>

        <!-- 2. Driver starting, devices being searched -->
        <div
          v-else-if="phase === 'applying'"
          class="flex items-center gap-2 py-4 text-sm text-content-muted"
        >
          <Spinner size="sm" />
          {{ t('components.indiSetup.searching', { driver: appliedDriverLabel }) }}
        </div>

        <!-- 3. What the driver found -->
        <template v-else-if="phase === 'result'">
          <template v-if="chosenDevice">
            <div
              class="flex items-start gap-3 rounded-control border border-status-ok/40 bg-status-ok/10 p-3"
            >
              <span class="tns-dot bg-status-ok mt-1.5"></span>
              <p class="text-sm text-content break-words">
                {{ t('components.indiSetup.found', { device: chosenDevice.DisplayName }) }}
              </p>
            </div>
            <p v-if="connectError" class="text-sm text-status-danger break-words">
              {{ connectError }}
            </p>
            <button
              type="button"
              class="tns-btn-primary"
              data-testid="indi-setup-connect"
              :disabled="isConnected"
              @click="connect"
            >
              <LinkIcon class="h-5 w-5" />
              {{
                connectError
                  ? t('components.indiSetup.connectAgain')
                  : t('components.selectDevices.connect')
              }}
            </button>
            <button
              v-if="connectError && canConfigure"
              type="button"
              class="tns-btn-secondary"
              @click="emit('open-config', chosenDevice)"
            >
              <Cog6ToothIcon class="h-5 w-5" />
              {{ t('components.indiSetup.openSettings') }}
            </button>
            <button
              v-if="connectError && offerPortCheck"
              type="button"
              class="tns-btn-secondary"
              data-testid="indi-setup-port-check"
              @click="showPortOverview = true"
            >
              {{ t('components.serialPorts.check') }}
            </button>
            <SerialPortOverviewDialog
              v-if="offerPortCheck"
              :show="showPortOverview"
              :focusAction="apiAction"
              @close="showPortOverview = false"
            />
          </template>

          <template v-else-if="scan.status === 'several'">
            <p class="text-sm text-content">{{ t('components.indiSetup.several') }}</p>
            <ul class="flex flex-col gap-1">
              <li v-for="device in scan.candidates" :key="device.Id">
                <button
                  type="button"
                  class="flex w-full min-h-touch items-center rounded-control border border-line px-3 py-2 text-left text-sm text-content hover:bg-surface-2"
                  @click="chooseDevice(device)"
                >
                  {{ device.DisplayName }}
                </button>
              </li>
            </ul>
          </template>

          <template v-else>
            <p class="text-sm text-content">
              {{
                scan.status === 'taken'
                  ? t('components.indiSetup.taken', {
                      device: scan.takenBy,
                      slot: otherSlotName,
                    })
                  : t('components.indiSetup.notFound')
              }}
            </p>
            <button type="button" class="tns-btn-primary" @click="searchAgain">
              <ArrowPathIcon class="h-5 w-5" />
              {{ t('components.indiSetup.searchAgain') }}
            </button>
          </template>

          <p v-if="errorText" class="text-sm text-status-danger break-words">{{ errorText }}</p>
          <button type="button" class="tns-btn-ghost" @click="backToDrivers">
            {{ t('components.indiSetup.otherDriver') }}
          </button>
        </template>

        <!-- 4. Connecting -->
        <template v-else-if="phase === 'connecting'">
          <div class="flex items-center gap-2 py-4 text-sm text-content-muted">
            <Spinner size="sm" />
            {{
              recovering === 'indi'
                ? t('components.selectDevices.reloadingDriver')
                : t('components.indiSetup.connecting', { device: chosenDevice?.DisplayName })
            }}
          </div>
          <button v-if="store.isPINS" type="button" class="tns-btn-secondary" @click="cancel">
            <XCircleIcon class="h-5 w-5" />
            {{ t('common.cancel') }}
          </button>
        </template>

        <p v-if="phase === 'choose' && errorText" class="text-sm text-status-danger break-words">
          {{ errorText }}
        </p>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowPathIcon,
  CheckIcon,
  Cog6ToothIcon,
  LinkIcon,
  XCircleIcon,
} from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import BrandDriverFinder from '@/components/equipment/BrandDriverFinder.vue';
import DriverFinderToggle from '@/components/equipment/DriverFinderToggle.vue';
import IndiSetupCheck from '@/components/equipment/IndiSetupCheck.vue';
import MountDriverFinder from '@/components/equipment/MountDriverFinder.vue';
import Indi3rdpartyInstallPanel from '@/components/setupWizard/Indi3rdpartyInstallPanel.vue';
import SerialPortOverviewDialog from '@/components/equipment/serialPorts/SerialPortOverviewDialog.vue';
import { useSerialPortCheck } from '@/composables/useSerialPortOverview';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { DEVICE_BRANDS } from '@/utils/deviceDriverCatalog';
import {
  DEVICE_MAP,
  applyIndiDriver,
  evaluateIndiScan,
  excludedDeviceIds,
  otherCameraSlot,
  reloadIndiDriver,
  setProfileDevice,
} from '@/utils/equipmentDevices';
import { cancelDeviceConnect, connectDevice } from '@/utils/deviceConnection';
import {
  indiDriverLabel,
  isMissingIndiDriver,
  isUntypedIndiDriver,
  prepareIndiDriverList,
  searchIndiDrivers,
} from '@/utils/indiSetup';
import { fetchIndiDriverList } from '@/utils/indiDriverList';

/**
 * "Set up a device via INDI" for one device type, opened from the device dropdown: pick the
 * driver, let it search, then connect what it found with one tap. Nothing connects without that
 * tap.
 */
const props = defineProps({
  show: { type: Boolean, default: false },
  // Key of DEVICE_MAP with indi: true, e.g. 'cameraAction'
  apiAction: { type: String, required: true },
  // Translated device type name for the title, e.g. "Camera"
  deviceName: { type: String, required: true },
  // Changing the driver restarts it, which would cut a live connection
  isConnected: { type: Boolean, default: false },
  // Same meaning as in selectDevices: when the device settings (cog) can be offered
  alwaysEnableConfig: { type: Boolean, default: false },
  configDeviceIds: { type: Array, default: () => [] },
});

const emit = defineEmits(['close', 'open-config', 'connected']);

const { t } = useI18n();
const store = apiStore();

const mapping = computed(() => DEVICE_MAP[props.apiAction]);
const indiType = computed(() => mapping.value?.indiType);
const isMount = computed(() => props.apiAction === 'mountAction');
const brandType = computed(() => (DEVICE_BRANDS[indiType.value] ? indiType.value : null));
const currentDriver = computed(() => {
  const driver = store.profileInfo?.[mapping.value?.section]?.IndiDriver;
  return driver && driver !== 'None' ? driver : '';
});

// choose | applying | result | connecting
const phase = ref('choose');
const drivers = ref([]);
const loadingDrivers = ref(false);
const listError = ref('');
const query = ref('');
const finderBusy = ref(false);
const appliedDriver = ref('');
const scan = ref({ status: 'none', candidates: [] });
const chosenDevice = ref(null);
const connectError = ref('');
const errorText = ref('');
const recovering = ref(null);
const showPortOverview = ref(false);
// Cameras connect over USB; for them a port overview has nothing to say.
const offerPortCheck = useSerialPortCheck(() => props.apiAction);

const busy = computed(
  () => phase.value === 'applying' || phase.value === 'connecting' || finderBusy.value
);
const filteredDrivers = computed(() => searchIndiDrivers(drivers.value, query.value));

function labelOf(name) {
  return indiDriverLabel(drivers.value.find((d) => d.Name === name) || { Name: name });
}
const currentDriverLabel = computed(() => labelOf(currentDriver.value));
const appliedDriverLabel = computed(() => labelOf(appliedDriver.value));

const finderLabel = computed(() =>
  isMount.value
    ? t('components.mountDriverFinder.openButton')
    : t('components.deviceDriverFinder.openButton', { device: props.deviceName })
);

// The 3rd party package search starts with the device type, as in the setup wizard. Types
// whose packages carry no such word start with the full list.
const INSTALL_SEEDS = {
  camera: 'camera',
  telescope: 'mount',
  focuser: 'focus',
  filterwheel: 'filter',
  flatpanel: 'flat',
  rotator: 'rotator',
};
const installSeed = computed(() => INSTALL_SEEDS[indiType.value] ?? '');

const otherSlotName = computed(() =>
  otherCameraSlot(props.apiAction) === 'cameraAction'
    ? t('components.connectEquipment.camera.name')
    : t('components.connectEquipment.guideCamera.name')
);

const canConfigure = computed(
  () =>
    props.alwaysEnableConfig ||
    Boolean(chosenDevice.value?.HasSetupDialog) ||
    props.configDeviceIds.includes(chosenDevice.value?.Id)
);

async function loadDrivers() {
  if (!indiType.value) return;
  loadingDrivers.value = true;
  listError.value = '';
  try {
    const list = await fetchIndiDriverList(indiType.value);
    drivers.value = prepareIndiDriverList(indiType.value, list, currentDriver.value);
  } catch (error) {
    console.error('[IndiSetupDialog] INDI driver list failed:', error);
    listError.value = t('components.setupWizard.driver.listFailed', { message: error.message });
  } finally {
    loadingDrivers.value = false;
  }
}

function reset() {
  phase.value = 'choose';
  query.value = '';
  appliedDriver.value = '';
  scan.value = { status: 'none', candidates: [] };
  chosenDevice.value = null;
  connectError.value = '';
  errorText.value = '';
}

watch(
  () => props.show,
  (show) => {
    if (!show) return;
    reset();
    loadDrivers();
  },
  { immediate: true }
);

// Shared by the result of applyIndiDriver and of a plain device list (after a finder).
function showScan(result) {
  scan.value = { ...result, takenBy: result.taken?.[0]?.DisplayName ?? '' };
  chosenDevice.value = result.status === 'one' ? result.candidates[0] : null;
  connectError.value = '';
  phase.value = 'result';
}

async function applyDriver(driverName) {
  if (props.isConnected || busy.value) return;
  appliedDriver.value = driverName;
  errorText.value = '';
  phase.value = 'applying';
  try {
    const { scan: result } = await applyIndiDriver(props.apiAction, driverName);
    if (driverName === 'None') {
      // Back to native devices only: nothing to search or connect here.
      close();
      return;
    }
    showScan(result);
  } catch (error) {
    console.error('[IndiSetupDialog] INDI driver change failed:', error);
    errorText.value = t('components.setupWizard.driver.changeFailed', { message: error.message });
    phase.value = 'choose';
  }
}

async function listDevices() {
  const response = await apiService[props.apiAction]('list-devices');
  return Array.isArray(response?.Response) ? response.Response : [];
}

// A finder has set (and possibly installed) the driver and rescanned already; read what it found.
async function onFinderApplied({ driver }) {
  appliedDriver.value = driver;
  await loadDrivers();
  try {
    const devices = await listDevices();
    showScan(evaluateIndiScan(devices, { excludeIds: excludedDeviceIds(props.apiAction) }));
  } catch (error) {
    console.error('[IndiSetupDialog] device list after finder failed:', error);
    errorText.value = t('components.setupWizard.driver.changeFailed', { message: error.message });
  }
}

// Restart the driver so it enumerates the hardware again - the fix for a device that was
// switched on after its driver started.
async function searchAgain() {
  const driver = appliedDriver.value || currentDriver.value;
  if (!driver || busy.value) return;
  errorText.value = '';
  phase.value = 'applying';
  try {
    await reloadIndiDriver(props.apiAction);
    const { scan: result } = await applyIndiDriver(props.apiAction, driver);
    showScan(result);
  } catch (error) {
    console.error('[IndiSetupDialog] search again failed:', error);
    errorText.value = t('components.setupWizard.driver.changeFailed', { message: error.message });
    phase.value = 'result';
  }
}

async function chooseDevice(device) {
  errorText.value = '';
  try {
    await setProfileDevice(props.apiAction, String(device.Id));
    chosenDevice.value = device;
  } catch (error) {
    console.error('[IndiSetupDialog] selecting the device failed:', error);
    errorText.value = t('components.setupWizard.driver.changeFailed', { message: error.message });
  }
}

async function connect() {
  if (!chosenDevice.value || props.isConnected) return;
  connectError.value = '';
  phase.value = 'connecting';
  try {
    const result = await connectDevice(props.apiAction, chosenDevice.value, {
      t,
      refreshDevices: listDevices,
      onRecovering: (kind) => (recovering.value = kind),
    });
    if (result.status === 'cancelled') {
      phase.value = 'result';
      return;
    }
    if (result.status === 'notFound') {
      chosenDevice.value = null;
      scan.value = { status: 'offline', candidates: [] };
      phase.value = 'result';
      return;
    }
    emit('connected', result.device);
    close();
  } catch (error) {
    console.error('[IndiSetupDialog] connect failed:', error);
    connectError.value = t('components.indiSetup.connectFailed', { message: error.message });
    phase.value = 'result';
  } finally {
    recovering.value = null;
  }
}

async function cancel() {
  try {
    await cancelDeviceConnect(props.apiAction);
  } catch (error) {
    console.error('[IndiSetupDialog] cancel failed:', error);
  }
}

function backToDrivers() {
  reset();
  loadDrivers();
}

function close() {
  phase.value = 'choose';
  emit('close');
}
</script>
