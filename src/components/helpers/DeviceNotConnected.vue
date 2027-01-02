<template>
  <div class="rounded-card border border-status-danger/30 bg-status-danger/10 p-4" role="status">
    <p class="text-center font-medium text-status-danger">{{ $t(messageKey) }}</p>
    <ConnectDevice v-if="device" :device="device" class="mt-3" />
  </div>
</template>

<script setup>
import ConnectDevice from '@/components/equipment/ConnectDevice.vue';

defineProps({
  messageKey: { type: String, required: true },
  // apiName of the missing device (deviceSlots.js): offers to connect it
  device: { type: String, default: '' },
});
</script>
