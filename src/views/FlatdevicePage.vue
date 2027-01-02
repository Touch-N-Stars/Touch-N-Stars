<template>
  <div class="@container mx-auto flex max-w-md flex-col gap-3 p-2 md:max-w-5xl">
    <h1 class="text-center text-xl font-bold short:hidden">{{ $t('components.flat.title') }}</h1>
    <DeviceNotConnected
      v-if="!store.flatdeviceInfo.Connected"
      messageKey="components.flat.please_connect_flatDevice"
      device="flatdevice"
    />
    <div v-else class="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @2xl:items-start">
      <div class="flex min-w-0 flex-col gap-3"><FlatdevicePanel /></div>
      <div class="flex min-w-0 flex-col gap-3">
        <FlatdeviceSettingsPanel />
        <DriverVersion :info="store.flatdeviceInfo" />
      </div>
    </div>
  </div>
</template>

<script setup>
import FlatdevicePanel from '@/components/devices/FlatdevicePanel.vue';
import FlatdeviceSettingsPanel from '@/components/flatdevice/FlatdeviceSettingsPanel.vue';
import DriverVersion from '@/components/helpers/DriverVersion.vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import { apiStore } from '@/store/store';

const store = apiStore();
</script>
