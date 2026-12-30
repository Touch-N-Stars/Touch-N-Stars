<template>
  <div class="rounded-card border border-status-danger/30 bg-status-danger/10 p-4" role="status">
    <p class="text-center font-medium text-status-danger">{{ $t(messageKey) }}</p>
    <router-link v-if="offerEquipment" to="/equipment" class="tns-btn-primary mt-3">
      {{ $t('components.connectEquipment.open') }}
    </router-link>
  </div>
</template>

<script setup>
defineProps({
  messageKey: { type: String, required: true },
  // For a page that is empty without the device: the way to connect it
  offerEquipment: { type: Boolean, default: false },
});
</script>
