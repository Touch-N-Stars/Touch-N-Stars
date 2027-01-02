<template>
  <div class="@container mx-auto flex max-w-md flex-col gap-3 p-2 md:max-w-5xl">
    <h1 class="text-center text-xl font-bold short:hidden">{{ $t('components.rotator.title') }}</h1>
    <DeviceNotConnected
      v-if="!store.rotatorInfo.Connected"
      messageKey="components.rotator.please_connect_rotator"
      device="rotator"
    />
    <div v-else class="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @2xl:items-start">
      <div class="flex min-w-0 flex-col gap-3"><RotatorPanel /></div>
      <div class="flex min-w-0 flex-col gap-3">
        <RotatorSettingsPanel />
        <DriverVersion :info="store.rotatorInfo" />
      </div>
    </div>
  </div>
</template>

<script setup>
import RotatorPanel from '@/components/devices/RotatorPanel.vue';
import RotatorSettingsPanel from '@/components/rotator/RotatorSettingsPanel.vue';
import DriverVersion from '@/components/helpers/DriverVersion.vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import { apiStore } from '@/store/store';

const store = apiStore();
</script>
