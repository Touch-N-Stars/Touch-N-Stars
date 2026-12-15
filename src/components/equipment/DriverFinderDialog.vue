<template>
  <!-- The driver finders of the INDI setup, opened straight from a device that does not connect.
       Raised layer: the device dropdown also lives in the full-screen setup wizard. -->
  <Modal
    :show="show"
    zIndex="z-overlay-modal"
    :disableClose="busy"
    :closeOnBackdropClick="!busy"
    @close="emit('close')"
  >
    <template #header>
      <h2 class="text-xl font-semibold">
        {{
          isMount
            ? $t('components.mountDriverFinder.title')
            : $t('components.deviceDriverFinder.openButton', { device: deviceName })
        }}
      </h2>
    </template>
    <template #body>
      <MountDriverFinder v-if="isMount" @busy="busy = $event" @applied="onApplied" />
      <div v-else :key="apiAction" class="flex flex-col gap-3" data-testid="brand-driver-finder">
        <BrandDriverFinder
          :deviceType="mapping.indiType"
          :apiAction="apiAction"
          :connected="connected"
          @busy="busy = $event"
          @applied="onApplied"
        />
        <IndiDriverSelect
          ref="driverSelect"
          :deviceType="mapping.indiType"
          :listAction="apiAction"
          :profileSection="mapping.section"
          :label="$t(SELECT_LABELS[mapping.indiType])"
          :connected="connected"
          @driver-applied="onApplied"
        />
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref } from 'vue';
import Modal from '@/components/helpers/Modal.vue';
import MountDriverFinder from '@/components/equipment/MountDriverFinder.vue';
import BrandDriverFinder from '@/components/equipment/BrandDriverFinder.vue';
import IndiDriverSelect from '@/components/setupWizard/IndiDriverSelect.vue';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { DEVICE_MAP } from '@/utils/equipmentDevices';

const props = defineProps({
  show: { type: Boolean, default: false },
  // A device type with a finder, see hasDriverFinder()
  apiAction: { type: String, required: true },
  // Translated device type name, e.g. "Camera"
  deviceName: { type: String, required: true },
  connected: { type: Boolean, default: false },
});

const emit = defineEmits(['close']);
const problemStore = useDeviceProblemStore();

const SELECT_LABELS = {
  camera: 'components.setupWizard.camera.selectDriver',
  focuser: 'components.setupWizard.focuser.selectDriver',
  filterwheel: 'components.setupWizard.filterWheel.selectDriver',
};

const busy = ref(false);
const driverSelect = ref(null);
const isMount = computed(() => props.apiAction === 'mountAction');
const mapping = computed(() => DEVICE_MAP[props.apiAction]);

// Another driver was set: what went wrong with the one before no longer counts.
function onApplied() {
  problemStore.clear(props.apiAction);
  driverSelect.value?.loadDrivers();
}
</script>
