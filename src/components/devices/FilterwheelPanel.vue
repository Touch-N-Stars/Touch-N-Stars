<template>
  <InfoFilterwheel compact class="tns-card p-3!" />
  <div class="tns-card flex flex-col gap-3">
    <FilterButtons />
    <PinsSettingToggle
      v-if="store.isPINS"
      device="filter"
      settingName="Unidirectional"
      labelKey="components.filterwheel.Unidirectional"
    />
  </div>
</template>

<script setup>
import FilterButtons from '@/components/filterwheel/FilterButtons.vue';
import InfoFilterwheel from '@/components/filterwheel/InfoFilterwheel.vue';
import PinsSettingToggle from '@/components/helpers/settings/PinsSettingToggle.vue';
import { usePolling } from '@/composables/usePolling';
import { useFilterStore } from '@/store/filterStore';
import { apiStore } from '@/store/store';

const store = apiStore();
const filterStore = useFilterStore();
usePolling(() => filterStore.readSettings(), 2000);
</script>
