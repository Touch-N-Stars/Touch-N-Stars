<template>
  <!-- What is needed at night of a device, over any page: from the bottom on a phone, in the middle
       on a tablet. Everything else stays on the device's own page. -->
  <Modal
    :show="Boolean(device)"
    :sheet="!isTablet"
    :title="device ? $t(device.labelKey) : ''"
    maxWidth="max-w-xl"
    bodyMaxHeight="max-h-[72vh]"
    @close="sheet.close()"
  >
    <template #header>
      <h2 v-if="device" class="min-w-0 flex-1 truncate text-lg font-bold">
        {{ $t(device.labelKey) }}
      </h2>
      <router-link
        v-if="device"
        :to="device.to"
        class="mr-2 flex min-h-touch items-center gap-1 px-2 text-sm text-accent"
        data-testid="device-sheet-page"
        @click="sheet.close()"
      >
        {{ $t('components.deviceSheet.allFunctions') }}
        <ChevronRightIcon class="h-4 w-4 shrink-0" />
      </router-link>
    </template>
    <template #body>
      <div v-if="device" class="flex w-full flex-col gap-3" :data-testid="`device-${device.id}`">
        <DeviceNotConnected
          v-if="!store[device.infoKey].Connected"
          messageKey="components.deviceSheet.notConnected"
          :device="device.apiName"
        />
        <component :is="CONTENT[device.id]" v-else />
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, defineAsyncComponent, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import Modal from '@/components/helpers/Modal.vue';
import { useOrientation } from '@/composables/useOrientation';
import { useDeviceSheetStore } from '@/store/deviceSheetStore';
import { apiStore } from '@/store/store';
import { deviceById } from '@/utils/deviceSheets';

const CONTENT = {
  camera: defineAsyncComponent(() => import('./CameraPanel.vue')),
  mount: defineAsyncComponent(() => import('@/components/mount/controlMount.vue')),
  autofocus: defineAsyncComponent(() => import('./FocuserPanel.vue')),
  guider: defineAsyncComponent(() => import('./GuiderPanel.vue')),
  filter: defineAsyncComponent(() => import('./FilterwheelPanel.vue')),
  rotator: defineAsyncComponent(() => import('./RotatorPanel.vue')),
  flat: defineAsyncComponent(() => import('./FlatdevicePanel.vue')),
  switch: defineAsyncComponent(() => import('./SwitchPanel.vue')),
};

const store = apiStore();
const sheet = useDeviceSheetStore();
const route = useRoute();
const device = computed(() => deviceById(sheet.deviceId));

const { orientation } = useOrientation();
const TABLET_MIN_SIDE = 600;
const isTablet = computed(
  () => Math.min(orientation.value.width, orientation.value.height) >= TABLET_MIN_SIDE
);

// A link in the sheet leads to another page, the mount's to the atlas
watch([() => route.fullPath, () => store.showSkyAtlas], () => sheet.close());
</script>
