<template>
  <div v-if="drives.length || message" class="flex flex-col gap-3">
    <div v-if="message" class="tns-card flex items-center gap-3 p-4">
      <ExclamationTriangleIcon v-if="failure" class="h-6 w-6 shrink-0 text-status-danger" />
      <CheckCircleIcon v-else class="h-6 w-6 shrink-0 text-status-ok" />
      <div class="min-w-0 flex-1 text-sm text-content">
        <p v-if="failure" class="font-semibold">{{ $t('components.backendErrors.usbCopy') }}</p>
        <p>{{ message }}</p>
      </div>
      <button
        type="button"
        class="flex min-h-touch min-w-touch items-center justify-center text-content-muted"
        :aria-label="$t('common.close')"
        @click="storageStore.dismissCopy()"
      >
        <XMarkIcon class="h-5 w-5" />
      </button>
    </div>
    <UsbDriveCard v-for="drive in drives" :key="drive.id" :drive="drive" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CheckCircleIcon, ExclamationTriangleIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { rigErrorText } from '@/services/rig/errorTexts';
import { useStorageStore } from '@/store/storageStore';
import UsbDriveCard from './UsbDriveCard.vue';

const { t } = useI18n();
const storageStore = useStorageStore();

const drives = computed(() => storageStore.drives ?? []);
const failure = computed(() => storageStore.unassignedFailure);
const message = computed(() => {
  if (failure.value) return rigErrorText(failure.value.error);
  return storageStore.isDoneWithoutDrive ? t('plugins.filebrowser.usb.lastDone') : '';
});
</script>
