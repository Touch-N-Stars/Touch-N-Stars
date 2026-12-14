<template>
  <!-- Opened from a failed connect, also inside the INDI setup dialog (z-overlay-modal) and the
       setup wizard, hence the layer above those. -->
  <Modal
    :show="show"
    zIndex="z-overlay-blocking"
    maxWidth="max-w-lg"
    bodyMaxHeight="max-h-[70vh]"
    @close="emit('close')"
  >
    <template #header>
      <h2 class="text-xl font-semibold">{{ $t('components.serialPorts.title') }}</h2>
    </template>
    <template #body>
      <SerialPortOverview v-if="show" :active="show" />
    </template>
  </Modal>
</template>

<script setup>
import Modal from '@/components/helpers/Modal.vue';
import SerialPortOverview from '@/components/equipment/serialPorts/SerialPortOverview.vue';

defineProps({
  show: { type: Boolean, default: false },
});

const emit = defineEmits(['close']);
</script>
