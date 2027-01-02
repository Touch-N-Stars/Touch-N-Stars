<template>
  <div
    v-for="(port, index) in store.switchInfo.ReadonlySwitches"
    :key="index"
    class="flex w-full min-h-11 items-center justify-between gap-3 rounded-chip bg-surface-2 px-3 py-2"
  >
    <SwitchName :port="port" />
    <span class="shrink-0 text-base font-semibold tabular-nums text-content">
      {{ formatReading(port.Value) }}
    </span>
  </div>
</template>

<script setup>
import SwitchName from '@/components/switch/SwitchName.vue';
import { apiStore } from '@/store/store';
import { formatReading } from '@/utils/switchPorts';

const store = apiStore();
</script>
