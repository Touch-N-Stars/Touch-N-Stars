<template>
  <div class="flex w-full items-center gap-2 p-4">
    <select v-model="settingsStore.flats.altitudeSite" class="tns-select w-28!">
      <option value="EAST">{{ $t('components.tppa.east') }}</option>
      <option value="WEST">{{ $t('components.tppa.west') }}</option>
    </select>

    <ButtonSlew
      class="w-full"
      secondary
      :label="t('components.flatassistant.button_slew_to_zenith')"
      :getCoordinates="zenithCoordinates"
      @finished="stopTracking"
    />
  </div>
</template>

<script setup>
import { onMounted } from 'vue';
import ButtonSlew from '@/components/mount/ButtonSlew.vue';
import apiService from '@/services/apiService';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { flatZenithCoordinates } from '@/utils/flatZenith';
import { useI18n } from 'vue-i18n';

const settingsStore = useSettingsStore();
const store = apiStore();
const { t } = useI18n();

const ALTITUDE_SITE = {
  EAST: 'EAST',
  WEST: 'WEST',
};

// Computed at click time: the sidereal time is not reactive, so a cached
// value drifts across the meridian and lands on the wrong pier side.
function zenithCoordinates() {
  return flatZenithCoordinates({
    altitudeSite: settingsStore.flats.altitudeSite,
    latDeg: store.profileInfo.AstrometrySettings.Latitude,
    lonDeg: store.profileInfo.AstrometrySettings.Longitude,
    date: new Date(),
  });
}

async function stopTracking() {
  try {
    await apiService.setTrackingMode(4);
  } catch (error) {
    console.error('Error stopping tracking after slew to zenith:', error);
  }
}

onMounted(() => {
  if (!settingsStore.flats.altitudeSite) {
    settingsStore.flats.altitudeSite = ALTITUDE_SITE.EAST;
  }
});
</script>
