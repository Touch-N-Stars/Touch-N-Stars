<template>
  <div class="flex flex-col gap-3">
    <!-- Only needed when the driver is missing: closed until asked for, so nobody meets
         packages and registries on the way to a driver that is already there. -->
    <button
      type="button"
      class="tns-btn-ghost justify-start! px-0! text-sm!"
      :aria-expanded="open"
      @click="toggle"
    >
      <ChevronDownIcon class="w-4 h-4 transition-transform" :class="{ 'rotate-180': open }" />
      {{ t('components.setupWizard.driver.installMissing') }}
    </button>
    <PinsIndi3rdpartyCard
      v-if="open"
      :drivers="drivers"
      :loading="isLoadingDrivers"
      :installing="isInstalling"
      :search-query="searchQuery"
      :selected-asset="selectedAsset"
      @refresh="loadDrivers"
      @search="loadDrivers"
      @install="openInstallModal"
      @edit-config="showRegistryModal = true"
      @update:search-query="searchQuery = $event"
      @update:selected-asset="selectedAsset = $event"
    />

    <p v-if="open && noInternet" class="text-sm text-status-warn break-words">
      {{ t('components.mountDriverFinder.noInternet') }}
    </p>
    <p v-if="installStatus" class="text-sm text-content-muted break-words">{{ installStatus }}</p>

    <!-- zIndex must clear the wizard overlay (z-overlay) but stay under the PINS
         upgrade overlay (z-dialog) - all of these teleport to body. -->
    <PinsIndiInstallConfirmModal
      :show="showInstallModal"
      :selected-item="selectedDriver"
      :installing="isInstalling"
      :error-message="installError"
      :ask-details="!isCatalogue"
      zIndex="z-overlay-modal"
      @close="closeInstallModal"
      @confirm="installDriver"
    />

    <PinsIndiRegistryEditModal
      :show="showRegistryModal"
      zIndex="z-overlay-modal"
      @close="showRegistryModal = false"
    />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import apiPinsService from '@/services/apiPinsService';
import PinsIndi3rdpartyCard from '@/components/pins/PinsIndi3rdpartyCard.vue';
import PinsIndiInstallConfirmModal from '@/components/pins/PinsIndiInstallConfirmModal.vue';
import PinsIndiRegistryEditModal from '@/components/pins/PinsIndiRegistryEditModal.vue';
import {
  buildIndiInstallPayload,
  extractIndiInstallErrorDetail,
  getIndiInstallDisplayName,
  parseIndiInstallJobId,
} from '@/components/pins/composables/indiInstallUtils';
import { pollJobUntilFinished } from '@/components/pins/composables/pinsJobPolling';
import { isNoInternet } from '@/components/pins/composables/installIndiDriver';
import { hasIndiCatalogue } from '@/utils/indiDriverList';

/**
 * Search, confirm and install a 3rd party INDI driver package.
 * Every device step of the wizard offers the same panel behind its
 * "device not listed?" toggle - only the search seed and the message
 * keys differ.
 */
const props = defineProps({
  // Biases the initial package list towards this device, e.g. 'mount'.
  // The user can clear the search field to widen it again.
  searchSeed: { type: String, default: '' },
  // i18n prefix holding installing/installSuccess/installFailed,
  // e.g. 'components.setupWizard.focuser'
  labelPrefix: { type: String, required: true },
});

const emit = defineEmits(['installed']);

const { t } = useI18n();

const drivers = ref([]);
const isLoadingDrivers = ref(false);
const searchQuery = ref('');
const selectedAsset = ref('');
const showInstallModal = ref(false);
const showRegistryModal = ref(false);
const isInstalling = ref(false);
const installError = ref('');
const installStatus = ref('');
const noInternet = ref(false);
// PINS finds type and label of its drivers itself, so the install dialog need not ask
const isCatalogue = ref(false);

const selectedDriver = computed(
  () => drivers.value.find((pkg) => pkg.assetName === selectedAsset.value) || null
);

async function loadDrivers() {
  if (isLoadingDrivers.value) return;
  isLoadingDrivers.value = true;
  try {
    const response = await apiPinsService.getPinsIndi3rdpartyPackages({
      onlyNotInstalled: true,
      q: searchQuery.value?.trim() || undefined,
    });
    noInternet.value = false;
    const packages = response?.packages || [];
    drivers.value = packages;
    if (!packages.some((pkg) => pkg.assetName === selectedAsset.value)) {
      selectedAsset.value = packages[0]?.assetName || '';
    }
  } catch (error) {
    // Without internet the list would just look empty, as if no driver existed.
    noInternet.value = isNoInternet(error);
    if (noInternet.value) {
      drivers.value = [];
      return;
    }
    console.error('[PinsWizard] 3rd party driver list failed:', error);
    installStatus.value = t('components.setupWizard.driver.listFailed', {
      message: error.message,
    });
  } finally {
    isLoadingDrivers.value = false;
  }
}

async function openInstallModal() {
  if (isInstalling.value || !selectedDriver.value) return;
  installError.value = '';
  isCatalogue.value = await hasIndiCatalogue();
  showInstallModal.value = true;
}

function closeInstallModal() {
  if (isInstalling.value) return;
  showInstallModal.value = false;
  installError.value = '';
}

async function installDriver(formInput) {
  if (isInstalling.value || !selectedDriver.value) return;

  let payload;
  try {
    payload = buildIndiInstallPayload(selectedDriver.value, formInput);
  } catch (error) {
    installError.value = error.message;
    return;
  }

  const label = payload.label ?? getIndiInstallDisplayName(selectedDriver.value);
  isInstalling.value = true;
  installError.value = '';
  installStatus.value = t(`${props.labelPrefix}.installing`, { label });

  try {
    const data = await apiPinsService.installPinsIndi3rdparty(payload);
    const jobId = parseIndiInstallJobId(data);

    if (jobId) {
      const pollResult = await pollJobUntilFinished(jobId);
      if (!pollResult.success) {
        throw new Error(pollResult.result?.status || 'unknown');
      }
    }

    showInstallModal.value = false;
    installStatus.value = t(`${props.labelPrefix}.installSuccess`, { label });
    await Promise.all([loadDrivers(), apiPinsService.rescanINDIDrivers()]);
    // The freshly installed driver only shows up after re-reading the INDI list.
    emit('installed');
  } catch (error) {
    console.error('[PinsWizard] 3rd party install failed:', error);
    const detail = extractIndiInstallErrorDetail(error);
    installError.value = detail;
    installStatus.value = t(`${props.labelPrefix}.installFailed`, { message: detail });
  } finally {
    isInstalling.value = false;
  }
}

// Opening the panel is the moment the user asks for the list.
const open = ref(false);
function toggle() {
  open.value = !open.value;
  if (!open.value || drivers.value.length) return;
  if (props.searchSeed) searchQuery.value = props.searchSeed;
  loadDrivers();
}
</script>
