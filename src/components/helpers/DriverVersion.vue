<template>
  <p v-if="info.DriverVersion" class="px-1 text-xs text-content-muted" data-testid="driver-version">
    {{ $t(labelKey) }}: {{ info.DriverVersion }}
  </p>
</template>

<script setup>
import { computed } from 'vue';

// The info of a connected device, e.g. store.rotatorInfo
const { info } = defineProps({ info: { type: Object, required: true } });

// Native drivers with a vendor SDK report its version and say so in DriverInfo ("SDK: 1.7.0; ...")
const labelKey = computed(() =>
  info.DriverInfo?.startsWith('SDK:')
    ? 'plugins.pinsDevices.lensControl.driver'
    : 'plugins.pinsDevices.info.driverVersion'
);
</script>
