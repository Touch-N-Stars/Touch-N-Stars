<template>
  <!-- One device in the serial port overview: type, INDI device name, connection state. -->
  <div class="flex items-center gap-2 text-sm">
    <span class="tns-dot" :class="device.connected ? 'bg-status-ok' : 'bg-content-faint'" />
    <span class="min-w-0 flex-1 break-words">
      <span class="font-semibold text-content">{{ $t(serialSlotNameKey(device.apiAction)) }}</span>
      <span class="text-content-muted"> · {{ device.deviceId }}</span>
    </span>
    <span
      class="shrink-0 text-xs"
      :class="device.connected ? 'text-status-ok' : 'text-content-muted'"
    >
      {{
        device.connected
          ? $t('components.serialPorts.connected')
          : $t('components.serialPorts.notConnected')
      }}
    </span>
  </div>
</template>

<script setup>
import { serialSlotNameKey } from '@/composables/useSerialPortOverview';

defineProps({
  device: { type: Object, required: true },
});
</script>
