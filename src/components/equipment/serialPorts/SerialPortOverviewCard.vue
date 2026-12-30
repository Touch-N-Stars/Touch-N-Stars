<template>
  <!-- Equipment page: collapsed until opened, so the ports are only polled while someone looks. -->
  <div v-if="supported" class="tns-card w-full">
    <button
      class="flex min-h-touch w-full items-center justify-between gap-2 text-left"
      :aria-expanded="open"
      data-testid="serial-port-card-toggle"
      @click="open = !open"
    >
      <span class="flex flex-col">
        <span class="tns-section-title">{{ $t('components.serialPorts.title') }}</span>
        <span class="text-xs text-content-muted">{{ $t('components.serialPorts.subtitle') }}</span>
      </span>
      <ChevronDownIcon
        class="h-5 w-5 shrink-0 text-content-muted transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </button>
    <SerialPortOverview v-if="open" :active="open" class="mt-3" />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import SerialPortOverview from '@/components/equipment/serialPorts/SerialPortOverview.vue';
import { useSerialPortSupport } from '@/composables/useSerialPortOverview';

const supported = useSerialPortSupport();
const open = ref(false);
</script>
