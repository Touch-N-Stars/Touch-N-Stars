<template>
  <!-- The devices of the profile, one line each. A device opens in place of the list, or beside it
       where there is room. -->
  <div ref="root" class="mx-auto flex w-full max-w-lg flex-col gap-4 p-2 lg:max-w-6xl">
    <header
      v-if="twoPanes || !current"
      class="flex flex-col gap-3 short:flex-row short:flex-wrap short:items-center"
    >
      <div class="text-center">
        <h1 class="text-xl font-bold text-content">{{ $t('pages.equipment.title') }}</h1>
        <p v-if="summary" class="text-sm text-content-muted">{{ summary }}</p>
      </div>
      <div class="tns-card short:min-w-0 short:flex-1"><profilSelect /></div>

      <PinsUpdateNotice v-if="settingsStore.startPage === 'equipment'" class="short:w-full" />

      <!-- An empty device list means different things while the profile is loading, could not be
           loaded, or really holds no device. -->
      <div
        v-if="profileNote"
        class="flex flex-col gap-2 short:w-full"
        data-testid="device-profile-note"
      >
        <p class="flex items-center gap-2 text-sm text-content-muted" role="status">
          <Spinner v-if="store.profileStatus === 'loading'" size="sm" />
          {{ $t(profileNote) }}
        </p>
        <button
          v-if="store.profileStatus === 'error'"
          type="button"
          class="tns-btn-secondary"
          @click="store.reloadProfile()"
        >
          {{ $t('components.deviceProfile.loadAgain') }}
        </button>
      </div>
    </header>

    <div :class="twoPanes ? 'grid grid-cols-[22rem_minmax(0,1fr)] items-start gap-4' : ''">
      <div v-if="twoPanes || !current" class="flex min-w-0 flex-col gap-4">
        <!-- Side by side the device itself shows what to do -->
        <SimpleRigCard
          v-if="!twoPanes && profileReady && problemDevices.length"
          problemsOnly
          data-testid="equipment-problems"
        />

        <section v-for="block in blocks" :key="block.id" class="flex flex-col gap-1">
          <h2 class="tns-section-title">{{ $t(block.titleKey) }}</h2>
          <ul
            class="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface-1"
          >
            <EquipmentRow
              v-for="slot in block.slots"
              :key="slot.apiName"
              :slot="slot"
              :inProfile="block.inProfile"
              :name="nameOf(slot.apiName)"
              :active="twoPanes && slot.apiName === current"
              @open="open(slot.apiName)"
            />
          </ul>
        </section>

        <SerialPortOverviewCard />

        <!-- End of night: park, close, warm and disconnect on the server (needs a plugin that has it) -->
        <button
          v-if="secureObservatory.supported && (hasAnyConnection || secureObservatory.running)"
          type="button"
          class="tns-btn-secondary gap-2"
          data-testid="end-night"
          @click="secureObservatory.openDialog()"
        >
          <MoonIcon class="h-5 w-5 shrink-0" />
          <span>{{
            secureObservatory.running
              ? $t('components.secureObservatory.running')
              : $t('components.secureObservatory.open')
          }}</span>
          <Spinner v-if="secureObservatory.running" size="sm" />
        </button>
        <button
          v-if="hasAnyConnection"
          type="button"
          class="tns-btn-danger"
          :disabled="isDisconnecting"
          data-testid="disconnect-all"
          @click="disconnectAll"
        >
          <Spinner v-if="isDisconnecting" size="sm" />
          {{ $t('components.connectEquipment.disconnectAll') }}
        </button>
      </div>

      <section v-show="current" class="flex min-w-0 flex-col gap-3" data-testid="equipment-device">
        <template v-if="current">
          <OverviewBack
            v-if="!twoPanes"
            :title="currentName"
            :overview="$t('pages.equipment.title')"
            data-testid="equipment-back"
            @click="close"
          />
          <h2 v-else class="text-base font-semibold text-content">{{ currentName }}</h2>
        </template>
        <!-- PHD2's camera: chosen before the guider. Always there, not only while it shows, because
             it finds out whether PHD2 may be connected (guidecamOk), also for "connect all". -->
        <selectGuiderCam
          v-if="store.isPINS && !isNativeGuiderChoice"
          v-show="current === 'guider'"
          :deviceName="$t('components.connectEquipment.guiderCam.name')"
        />
        <!-- Once in use it stays, also when another device gets a problem -->
        <DeviceSetup
          v-if="current"
          :key="current"
          :apiName="current"
          :lead="!twoPanes"
          @pointerdown.capture="keepOpen"
          @focusin="keepOpen"
        />
      </section>
    </div>

    <!-- Last in the column, so it stays in reach above the status bar -->
    <div v-if="showConnectAll" class="tns-action-bar w-full bg-ground!">
      <button
        type="button"
        class="tns-btn-primary"
        :disabled="isConnecting || !profileReady"
        data-testid="connect-all"
        @click="connectAll"
      >
        <Spinner v-if="isConnecting" size="sm" />
        {{ $t('components.connectEquipment.connectAll') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { MoonIcon } from '@heroicons/vue/24/outline';
import PinsUpdateNotice from '@/components/pins/PinsUpdateNotice.vue';
import { useSettingsStore } from '@/store/settingsStore';
import DeviceSetup from '@/components/equipment/DeviceSetup.vue';
import EquipmentRow from '@/components/equipment/EquipmentRow.vue';
import SerialPortOverviewCard from '@/components/equipment/serialPorts/SerialPortOverviewCard.vue';
import selectGuiderCam from '@/components/guider/PHD2/selectGuiderCam.vue';
import OverviewBack from '@/components/helpers/OverviewBack.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import profilSelect from '@/components/profil/profilSelect.vue';
import SimpleRigCard from '@/components/simpleMode/SimpleRigCard.vue';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { useOrientation } from '@/composables/useOrientation';
import { useOverview } from '@/composables/useOverview';
import { useProfileDeviceNames } from '@/composables/useProfileDeviceNames';
import { useSecureObservatoryStore } from '@/store/secureObservatoryStore';
import { apiStore } from '@/store/store';
import { DEVICE_SLOTS, slotForApiName, slotNameKey } from '@/utils/deviceSlots';

const props = defineProps({
  /** apiName of the device to open (/equipment?device=mount) */
  device: { type: String, default: null },
});

const TWO_PANES_WIDTH = 1024;

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const store = apiStore();
const settingsStore = useSettingsStore();
const { orientation } = useOrientation();
const twoPanes = computed(() => orientation.value.width >= TWO_PANES_WIDTH);
const { nameOf } = useProfileDeviceNames();

const secureObservatory = useSecureObservatoryStore();
// Re-asked after every reconnect: the plugin may have been updated in between.
watch(
  () => store.isTnsPluginConnected,
  (connected) => connected && secureObservatory.checkSupport(),
  { immediate: true }
);

const {
  isConnecting,
  isDisconnecting,
  isNativeGuiderChoice,
  guideCameraSlot,
  equipmentToConnect,
  allConnected,
  hasAnyConnection,
  problemDevices,
  isDeviceConnected,
  connectAll,
  disconnectAll,
} = useEquipmentConnection();

const profileReady = computed(() => store.profileStatus === 'ready');
// Locale key of what to say about the profile, '' when there is nothing to say
const profileNote = computed(() => {
  if (store.profileStatus === 'loading') return 'components.deviceProfile.loading';
  if (store.profileStatus === 'error') return 'components.deviceProfile.failed';
  return store.existingEquipmentList.length === 0 ? 'components.deviceProfile.empty' : '';
});
const summary = computed(() => {
  const total = equipmentToConnect.value.length;
  if (!profileReady.value || !total) return '';
  const connected = equipmentToConnect.value.filter(({ apiName }) => isDeviceConnected(apiName));
  return t('components.simpleMode.steps.connect.summary', { connected: connected.length, total });
});

// PINS' guide camera slot belongs to the built-in guider; PHD2 opens its camera itself
const slots = computed(() =>
  DEVICE_SLOTS.filter(({ apiName }) => apiName !== 'guidecamera' || guideCameraSlot.value)
);
const blocks = computed(() => {
  if (!profileReady.value) {
    const titleKey = 'components.rigPage.devices';
    return [{ id: 'all', titleKey, slots: slots.value, inProfile: null }];
  }
  const inProfile = ({ apiName }) =>
    isDeviceConnected(apiName) ||
    equipmentToConnect.value.some((device) => device.apiName === apiName);
  return [
    {
      id: 'profile',
      titleKey: 'components.equipmentPage.inProfile',
      slots: slots.value.filter(inProfile),
      inProfile: true,
    },
    {
      id: 'free',
      titleKey: 'components.equipmentPage.notSetUp',
      slots: slots.value.filter((slot) => !inProfile(slot)),
      inProfile: false,
    },
  ].filter((block) => block.slots.length);
});

const root = ref(null);
const known = (apiName) => (slotForApiName(apiName) ? apiName : null);
const { opened, open, close } = useOverview(root, {
  twoPanes: () => twoPanes.value,
  initial: known(props.device),
});

// Side by side there is always one open: what needs help first
const current = computed(() => {
  const offered = (apiName) => slots.value.some((slot) => slot.apiName === apiName);
  if (opened.value && offered(opened.value)) return opened.value;
  if (!twoPanes.value || !profileReady.value) return null;
  return problemDevices.value[0]?.apiName ?? blocks.value[0]?.slots[0]?.apiName ?? null;
});
const currentName = computed(() => t(slotNameKey(slotForApiName(current.value).apiAction)));
function keepOpen() {
  opened.value = current.value;
}

// The address holds the open device: turning the phone builds the page anew
watch(opened, (device) => {
  if (route.path !== '/equipment' || (route.query.device ?? null) === device) return;
  router.replace({ path: '/equipment', query: device ? { device } : {} });
});
// Another link to this page while it is open
watch(
  () => props.device,
  (device) => {
    if (known(device) === opened.value) return;
    if (known(device)) open(device);
    else close();
  }
);

const showConnectAll = computed(
  () =>
    (twoPanes.value || !current.value) &&
    store.profileStatus !== 'error' &&
    (!profileReady.value || isConnecting.value || !allConnected.value)
);
</script>
