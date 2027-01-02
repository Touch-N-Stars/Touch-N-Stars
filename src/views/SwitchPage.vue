<template>
  <div class="@container mx-auto flex max-w-md flex-col gap-3 p-2 md:max-w-5xl">
    <h1 class="text-center text-xl font-bold short:hidden">
      {{ $t('components.connectEquipment.switch.name') }}
    </h1>
    <DeviceNotConnected
      v-if="!store.switchInfo.Connected"
      messageKey="components.switch.please_connect_switch"
      device="switch"
    />
    <div
      v-else
      class="grid grid-cols-1 gap-3 @2xl:grid-flow-col @2xl:auto-cols-fr @2xl:grid-cols-none @2xl:items-start"
    >
      <SwitchPanel />
    </div>
  </div>
</template>

<script setup>
import SwitchPanel from '@/components/devices/SwitchPanel.vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import { apiStore } from '@/store/store';

const store = apiStore();
</script>
