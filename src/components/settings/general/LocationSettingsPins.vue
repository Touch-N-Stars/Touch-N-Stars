<template>
  <!-- GPS Coordinates (PINS-only) -->
  <div v-if="store.isBackendReachable" class="tns-card flex flex-col gap-2 sm:gap-3">
    <h3 class="tns-section-title">
      {{ $t('components.settings.coordinates') }}
    </h3>

    <!-- Current stored coordinates (read-only) -->
    <div class="grid grid-cols-2 gap-2">
      <div class="bg-surface-2 rounded-md p-2">
        <div class="flex items-center justify-between mb-1">
          <p class="text-xs font-medium text-content-muted">{{ $t('setup.currentNinaCoords') }}</p>
          <button
            @click="locationStore.loadFromAstrometrySettings()"
            class="text-content-faint hover:text-accent transition-colors"
            :title="$t('common.refresh')"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </button>
        </div>
        <p class="text-xs text-content">
          {{ $t('setup.coordLat') }}: {{ formatCoord(ninaCoords.latitude, 'lat') ?? '—' }}
        </p>
        <p class="text-xs text-content">
          {{ $t('setup.coordLon') }}: {{ formatCoord(ninaCoords.longitude, 'lon') ?? '—' }}
        </p>
        <p class="text-xs text-content">
          {{ $t('setup.coordAlt') }}: {{ ninaCoords.elevation ?? '—' }}
          {{ $t('setup.coordUnit') }}
        </p>
      </div>
      <div class="bg-surface-2 rounded-md p-2">
        <div class="flex items-center justify-between mb-1">
          <p class="text-xs font-medium text-content-muted">{{ $t('setup.currentMountCoords') }}</p>
          <button
            @click="locationStore.loadMountCoords()"
            class="text-content-faint hover:text-accent transition-colors"
            :class="{ 'animate-spin': mountCoordsLoading }"
            :title="$t('common.refresh')"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </button>
        </div>
        <template v-if="mountCoordsLoading">
          <p class="text-xs text-content-faint">{{ $t('setup.loadingCoords') }}</p>
        </template>
        <template v-else-if="!mountCoords.connected">
          <p class="text-xs text-content-faint">{{ $t('setup.mountNotConnected') }}</p>
        </template>
        <template v-else-if="!mountCoords.siteLocationSupported">
          <p class="text-xs text-status-warn">{{ $t('setup.coordsNotSupported') }}</p>
        </template>
        <template v-else>
          <p class="text-xs text-content">
            {{ $t('setup.coordLat') }}: {{ formatCoord(mountCoords.latitude, 'lat') ?? '—' }}
          </p>
          <p class="text-xs text-content">
            {{ $t('setup.coordLon') }}: {{ formatCoord(mountCoords.longitude, 'lon') ?? '—' }}
          </p>
          <p class="text-xs text-content">
            {{ $t('setup.coordAlt') }}: {{ mountCoords.elevation }} {{ $t('setup.coordUnit') }}
          </p>
        </template>
      </div>
    </div>

    <!-- Mismatch warning -->
    <div
      v-if="coordsMismatch"
      class="flex items-start gap-2 rounded-md bg-status-warn/10 border border-status-warn/40 p-2 text-xs text-status-warn"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        class="h-4 w-4 mt-0.5 shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        stroke-width="2"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
        />
      </svg>
      <span>{{ $t('components.settings.coordsMismatchWarning') }}</span>
    </div>

    <!-- Editable inputs -->
    <div class="grid grid-cols-2 md:flex md:gap-4 md:items-end gap-2">
      <div class="flex flex-col min-w-0 md:flex-1">
        <label class="text-xs md:text-sm text-content mb-1">{{
          $t('components.setupWizard.location.latitude')
        }}</label>
        <NumberInputPicker
          v-model="latitude"
          :label="``"
          :labelKey="'latitude'"
          :min="-90"
          :max="90"
          :step="0.001"
          :decimalPlaces="3"
          :placeholder="$t('components.setupWizard.location.latitude')"
          inputId="latitude"
          wrapperClass="w-full"
        />
      </div>
      <div class="flex flex-col min-w-0 md:flex-1">
        <label class="text-xs md:text-sm text-content mb-1">{{
          $t('components.setupWizard.location.longitude')
        }}</label>
        <NumberInputPicker
          v-model="longitude"
          :label="``"
          :labelKey="'longitude'"
          :min="-180"
          :max="180"
          :step="0.001"
          :decimalPlaces="3"
          :placeholder="$t('components.setupWizard.location.longitude')"
          inputId="longitude"
          wrapperClass="w-full"
        />
      </div>
      <div class="flex flex-col min-w-0 md:flex-1">
        <label class="text-xs md:text-sm text-content mb-1">{{
          $t('components.setupWizard.location.altitude')
        }}</label>
        <NumberInputPicker
          v-model="altitude"
          :label="``"
          :labelKey="'altitude'"
          :min="-500"
          :max="9000"
          :step="1"
          :decimalPlaces="0"
          :placeholder="$t('components.setupWizard.location.altitude')"
          inputId="altitude"
          wrapperClass="w-full"
        />
      </div>
      <!-- Spelled out like in the setup assistant: a bare pin icon was not recognised as
           "take the location from this device". -->
      <button
        @click="getCurrentLocation"
        :disabled="gpsLoading"
        class="tns-btn-secondary w-auto! md:shrink-0 col-span-2 md:self-end whitespace-nowrap"
      >
        <Spinner v-if="gpsLoading" size="sm" />
        <MapPinIcon v-else class="h-5 w-5" />
        {{
          gpsLoading
            ? $t('components.setupWizard.location.locating')
            : $t('components.setupWizard.location.useCurrentLocation')
        }}
      </button>
    </div>
    <div v-if="gpsError" class="mt-2 text-sm text-status-danger">
      {{ gpsError }}
    </div>

    <!-- Sync direction dropdown -->
    <div class="flex flex-col gap-1">
      <label class="text-xs md:text-sm text-content">{{ $t('setup.syncDirection') }}</label>
      <select v-model="syncDirection" class="tns-select text-sm">
        <option value="NOSYNC">{{ $t('setup.syncDirectionNosync') }}</option>
        <option value="TOAPPLICATION">{{ $t('setup.syncDirectionToApplication') }}</option>
        <option value="TOTELESCOPE">{{ $t('setup.syncDirectionToTelescope') }}</option>
      </select>
    </div>

    <button @click="saveLocation" class="tns-btn-primary mt-1">
      {{ $t('components.settings.save') }}
    </button>
  </div>
</template>

<script setup>
import { MapPinIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import { computed, onMounted } from 'vue';
import { apiStore } from '@/store/store';
import {
  latitude,
  longitude,
  altitude,
  gpsError,
  gpsLoading,
  getCurrentLocation,
  useLocationStore,
  syncDirection,
  ninaCoords,
  mountCoords,
  mountCoordsLoading,
  formatCoord,
  mountSiteDiffers,
} from '@/utils/location';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';

const store = apiStore();
const locationStore = useLocationStore();

const coordsMismatch = computed(() => {
  if (
    !mountCoords.value.connected ||
    !mountCoords.value.siteLocationSupported ||
    mountCoordsLoading.value
  )
    return false;
  return mountSiteDiffers(ninaCoords.value, mountCoords.value);
});

async function saveLocation() {
  await locationStore.saveCoordinates();
  await locationStore.loadFromAstrometrySettings();
  locationStore.loadMountCoords(); // fire-and-forget
}

locationStore.followPinsDetection();
onMounted(async () => {
  if (store.isBackendReachable) {
    await locationStore.loadFromAstrometrySettings();
    locationStore.loadMountCoords(); // fire-and-forget
    const storedCoords = store.profileInfo.AstrometrySettings;
    if (storedCoords) {
      latitude.value = storedCoords.Latitude;
      longitude.value = storedCoords.Longitude;
      altitude.value = storedCoords.Elevation || 0;
    }
  }
});
</script>
