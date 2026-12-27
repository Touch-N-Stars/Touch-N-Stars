<template>
  <div v-if="drives.length || finishedWithoutDrive" class="flex flex-col gap-3">
    <UsbDriveCard v-for="drive in drives" :key="drive.id" :drive="drive" />
    <!-- Windows takes an ejected drive off the list at once. -->
    <div v-if="finishedWithoutDrive" class="tns-card flex items-center gap-3 p-4">
      <CheckCircleIcon class="h-6 w-6 shrink-0 text-status-ok" />
      <p class="min-w-0 flex-1 text-sm text-content">
        {{ $t('plugins.filebrowser.usb.lastDone') }}
      </p>
      <button
        type="button"
        class="flex min-h-touch min-w-touch items-center justify-center text-content-muted"
        :aria-label="$t('common.close')"
        @click="storageStore.dismissCopy()"
      >
        <XMarkIcon class="h-5 w-5" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { CheckCircleIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useStorageStore } from '@/store/storageStore';
import UsbDriveCard from './UsbDriveCard.vue';

const storageStore = useStorageStore();

const drives = computed(() => storageStore.drives ?? []);
const finishedWithoutDrive = computed(() => {
  const result = storageStore.shownCopy?.result;
  return Boolean(result?.ejected) && !drives.value.some(({ id }) => id === result.drive);
});
</script>
