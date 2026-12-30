<template>
  <!-- Devices without a detected connection: set to one that is not there, or left to the
       driver's own search. -->
  <section v-if="missing.length" class="flex flex-col gap-2">
    <h3 class="text-sm font-semibold text-status-warn">
      {{ $t('components.serialPorts.missingTitle') }}
    </h3>
    <div
      v-for="device in missing"
      :key="device.apiAction"
      class="flex flex-col gap-1 rounded-control border border-status-warn p-3"
    >
      <SerialPortDeviceLine :device="device" />
      <p class="text-xs text-status-warn break-all">
        {{ $t('components.serialPorts.missingPort', { port: device.path }) }}
      </p>
    </div>
  </section>

  <section v-if="searching.length" class="flex flex-col gap-2">
    <h3 class="text-sm font-semibold text-content">
      {{ $t('components.serialPorts.searchingTitle') }}
    </h3>
    <p class="text-xs text-content-muted">{{ $t('components.serialPorts.searchingHint') }}</p>
    <div
      v-for="device in searching"
      :key="device.apiAction"
      class="rounded-control border border-line p-3"
    >
      <SerialPortDeviceLine :device="device" />
    </div>
  </section>
</template>

<script setup>
import SerialPortDeviceLine from '@/components/equipment/serialPorts/SerialPortDeviceLine.vue';

// Both as analyzeSerialSetup() returns them
defineProps({
  missing: { type: Array, required: true },
  searching: { type: Array, required: true },
});
</script>
