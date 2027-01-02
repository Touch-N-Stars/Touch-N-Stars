<template>
  <div class="@container mx-auto flex max-w-md flex-col gap-3 p-2 md:max-w-5xl">
    <h1 class="text-center text-xl font-bold short:hidden">
      {{ $t('components.filterwheel.title') }}
    </h1>
    <div class="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @2xl:items-start">
      <div class="flex min-w-0 flex-col gap-3">
        <DeviceNotConnected
          v-if="!store.filterInfo.Connected"
          messageKey="components.filterwheel.please_connect_filterwheel"
          device="filter"
        />
        <FilterwheelPanel v-else />
      </div>
      <!-- The list belongs to the profile, so it can be edited while the wheel is off -->
      <FilterSettings class="min-w-0" />
    </div>
  </div>
</template>

<script setup>
import FilterwheelPanel from '@/components/devices/FilterwheelPanel.vue';
import FilterSettings from '@/components/filterwheel/settings/FilterSettings.vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import { apiStore } from '@/store/store';

const store = apiStore();
</script>
