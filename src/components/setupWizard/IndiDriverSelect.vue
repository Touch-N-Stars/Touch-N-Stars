<template>
  <label class="flex flex-col gap-1">
    <span class="text-xs font-semibold uppercase text-content-muted">{{ label }}</span>
    <select
      v-model="selectedDriver"
      class="tns-select"
      :disabled="loading || saving || connected"
      @change="applyDriver"
    >
      <option value="None">{{ t('components.setupWizard.driver.none') }}</option>
      <option v-for="driver in typedDrivers" :key="driver.Name" :value="driver.Name">
        {{ optionLabel(driver) }}
      </option>
      <!-- Set by the brand finder, but filed under another type in PINS' driver list, or no
           longer installed -->
      <option v-if="unlistedDriver" :value="unlistedDriver.Name">
        {{ optionLabel(unlistedDriver) }}
      </option>
      <optgroup v-if="otherDrivers.length" :label="t('components.indiSetup.otherDrivers')">
        <option v-for="driver in otherDrivers" :key="driver.Name" :value="driver.Name">
          {{ optionLabel(driver) }}
        </option>
      </optgroup>
    </select>
    <span v-if="loading" class="text-xs text-content-faint">
      {{ t('components.setupWizard.driver.loading') }}
    </span>
    <span v-else-if="saving" class="text-xs text-content-faint">
      {{ t('components.setupWizard.driver.applying') }}
    </span>
    <span v-else-if="connected" class="text-xs text-content-faint">
      {{ t('components.deviceDriverFinder.disconnectFirst') }}
    </span>
    <span v-else-if="resultText" class="text-xs text-status-ok break-words">{{ resultText }}</span>
    <span v-if="errorMessage" class="text-xs text-status-danger break-words">{{
      errorMessage
    }}</span>
  </label>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { applyIndiDriver, isUnlistedIndiDriver } from '@/utils/equipmentDevices';
import { fetchIndiDriverList } from '@/utils/indiDriverList';
import {
  indiDriverLabel,
  isMissingIndiDriver,
  isUntypedIndiDriver,
  prepareIndiDriverList,
  unlistedIndiDriverEntry,
} from '@/utils/indiSetup';

/**
 * Single-device INDI driver picker for the setup wizard and the simple mode card. The device
 * dropdown offers the same through its INDI setup dialog (IndiSetupDialog.vue).
 */
const props = defineProps({
  // INDI device type for getINDIDeviceList (e.g. 'telescope', 'filterwheel')
  deviceType: { type: String, required: true },
  // Key of DEVICE_MAP, e.g. 'mountAction'
  listAction: { type: String, required: true },
  // Profile section holding the current driver, e.g. 'TelescopeSettings'
  profileSection: { type: String, required: true },
  label: { type: String, required: true },
  // Changing the driver restarts it, which would cut a live connection
  connected: { type: Boolean, default: false },
});

const emit = defineEmits(['driver-applied']);

const { t } = useI18n();
const store = apiStore();

const drivers = ref([]);
// As PINS lists them, also the drivers of other types; tells what an unlisted driver is
const allDrivers = ref([]);
const typedDrivers = computed(() => drivers.value.filter((d) => !isUntypedIndiDriver(d)));
const otherDrivers = computed(() => drivers.value.filter(isUntypedIndiDriver));
const selectedDriver = ref('None');
const loading = ref(false);
const saving = ref(false);
const errorMessage = ref('');
const resultText = ref('');

const unlistedDriver = computed(() => {
  const name = selectedDriver.value;
  if (loading.value || !isUnlistedIndiDriver(props.deviceType, name, drivers.value)) return null;
  // A failed list says nothing about the driver
  return unlistedIndiDriverEntry(name, allDrivers.value);
});

function optionLabel(driver) {
  const label = indiDriverLabel(driver);
  if (isMissingIndiDriver(driver)) {
    return `${label} (${t('components.indiSetup.driverNotInstalled')})`;
  }
  return driver.Detected ? `${label} (${t('components.indiSetup.detected')})` : label;
}

async function loadDrivers() {
  loading.value = true;
  errorMessage.value = '';
  // A driver set elsewhere (brand or mount finder) makes the last result outdated
  resultText.value = '';
  try {
    // No current driver here: unlistedDriver adds it, and keeps doing so when it changes
    allDrivers.value = await fetchIndiDriverList(props.deviceType);
    drivers.value = prepareIndiDriverList(props.deviceType, allDrivers.value, '');
  } catch (error) {
    console.error('[PinsWizard] INDI driver list failed:', error);
    // An older list could offer drivers that are gone by now
    allDrivers.value = [];
    drivers.value = [];
    errorMessage.value = t('components.setupWizard.driver.listFailed', {
      message: error.message,
    });
  } finally {
    // Read after the request, so a profile change made meanwhile wins, and also when the list
    // failed: the dropdown must not claim "None" or keep an outdated driver. unlistedDriver
    // adds the option for it.
    selectedDriver.value = store.profileInfo?.[props.profileSection]?.IndiDriver || 'None';
    loading.value = false;
  }
}

async function applyDriver() {
  saving.value = true;
  errorMessage.value = '';
  resultText.value = '';
  try {
    // Also selects the driver's device in the list above: before, it only showed up there and
    // a beginner had to notice and pick it.
    const { deviceId } = await applyIndiDriver(props.listAction, selectedDriver.value);
    if (deviceId && selectedDriver.value !== 'None') {
      resultText.value = t('components.deviceDriverFinder.applied', { device: deviceId });
    }
    emit('driver-applied', selectedDriver.value);
  } catch (error) {
    console.error('[PinsWizard] INDI driver change failed:', error);
    errorMessage.value = t('components.setupWizard.driver.changeFailed', {
      message: error.message,
    });
  } finally {
    saving.value = false;
  }
}

onMounted(loadDrivers);

defineExpose({ loadDrivers });
</script>
