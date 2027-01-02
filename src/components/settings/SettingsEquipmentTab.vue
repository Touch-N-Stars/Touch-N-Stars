<template>
  <div class="flex flex-col gap-4">
    <settingsTelescope />
    <settings-sensor />
    <settingsMount v-if="store.isPINS" />
    <!-- The filter wheel page is hidden in the simple mode, so its filter list lives here too -->
    <FilterSettings v-if="hasFilterWheel" />
  </div>
</template>

<script setup>
import settingsSensor from '@/components/settings/camera/settingsSensor.vue';
import settingsTelescope from '@/components/settings/telescope/settingsTelescope.vue';
import settingsMount from '@/components/settings/mount/settingsMount.vue';
import FilterSettings from '@/components/filterwheel/settings/FilterSettings.vue';
import { computed } from 'vue';
import { apiStore } from '@/store/store';
import { useFilterStore } from '@/store/filterStore';
import { usePolling } from '@/composables/usePolling';

const store = apiStore();
const filterStore = useFilterStore();

// A wheel in the profile is enough: names and focus offsets can be edited while it is off
const hasFilterWheel = computed(() => {
  const id = store.profileInfo?.FilterWheelSettings?.Id;
  return Boolean(store.filterInfo?.Connected || (id && id !== 'No_Device'));
});

// The PINS device options of the wheel, as on the filter wheel page (no-op while disconnected)
usePolling(() => filterStore.readSettings(), 2000);
</script>
