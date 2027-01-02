<template>
  <section v-if="isWanderer" class="tns-card flex flex-col gap-2">
    <h2 class="tns-section-title">{{ $t('components.flat.settings.title') }}</h2>
    <div class="flex flex-col divide-y divide-line">
      <DeviceValueSetting
        labelKey="components.flat.settings.heater"
        inputId="flat-heater"
        :max="3"
        :read="apiService.flatdeviceGetHeater"
        :write="apiService.flatdeviceSetHeater"
      />
      <DeviceValueSetting
        labelKey="components.flat.settings.openPosition"
        inputId="flat-open-position"
        :max="360"
        :step="0.1"
        :read="apiService.flatdeviceGetOpenPosition"
        :write="apiService.flatdeviceSetOpenPosition"
      />
      <DeviceValueSetting
        labelKey="components.flat.settings.closedPosition"
        inputId="flat-closed-position"
        :max="360"
        :step="0.1"
        :read="apiService.flatdeviceGetClosedPosition"
        :write="apiService.flatdeviceSetClosedPosition"
      />
    </div>
  </section>
  <TrainedFlatExposureSettings />
</template>

<script setup>
import { computed } from 'vue';
import TrainedFlatExposureSettings from '@/components/flatdevice/settings/TrainedFlatExposureSettings.vue';
import DeviceValueSetting from '@/components/helpers/settings/DeviceValueSetting.vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';

const store = apiStore();
const isWanderer = computed(() => store.flatdeviceInfo.Name?.includes('Wanderer') ?? false);
</script>
