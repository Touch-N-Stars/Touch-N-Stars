<template>
  <Modal :show="show" max-width="max-w-md" @close="$emit('close')">
    <template #header>
      <h2 class="text-lg font-bold">{{ $t('plugins.filebrowser.usb.chooseDrive') }}</h2>
    </template>
    <template #body>
      <div class="flex w-full flex-col gap-2">
        <button
          v-for="drive in drives"
          :key="drive.id"
          type="button"
          class="tns-btn-secondary justify-start"
          @click="$emit('choose', drive)"
        >
          <UsbIcon class="h-5 w-5 shrink-0" />
          <span class="truncate">{{ drive.name }}</span>
        </button>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import Modal from '@/components/helpers/Modal.vue';
import UsbIcon from './UsbIcon.vue';

defineProps({
  show: { type: Boolean, default: false },
  drives: { type: Array, default: () => [] },
});

defineEmits(['close', 'choose']);
</script>
