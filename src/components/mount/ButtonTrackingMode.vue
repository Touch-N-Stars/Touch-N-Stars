<template>
  <!-- px-2!/text-xs! override the base tns-btn px-4/text-sm so the labels fit on
       one line in the cramped 5-button row; ! is required because Tailwind
       sorts px-4/text-sm after px-2/text-xs so the base would otherwise win. -->
  <button
    v-if="store.mountInfo.CanSetTrackingEnabled"
    @click="setTrackingMode(0)"
    :disabled="store.mountIsParked"
    class="tns-btn-secondary px-2! text-xs!"
    :class="{ 'border-accent': store.mountInfo.TrackingMode === 'Sidereal' }"
  >
    {{ $t('components.mount.control.siderial') }}
  </button>
  <button
    v-if="canTrack('Lunar')"
    @click="setTrackingMode(1)"
    :disabled="store.mountIsParked"
    class="tns-btn-secondary px-2! text-xs!"
    :class="{ 'border-accent': store.mountInfo.TrackingMode === 'Lunar' }"
  >
    Lunar
  </button>
  <button
    v-if="canTrack('Solar')"
    @click="setTrackingMode(2)"
    :disabled="store.mountIsParked"
    class="tns-btn-secondary px-2! text-xs!"
    :class="{ 'border-accent': store.mountInfo.TrackingMode === 'Solar' }"
  >
    Solar
  </button>
  <button
    v-if="canTrack('King')"
    @click="setTrackingMode(3)"
    :disabled="store.mountIsParked"
    class="tns-btn-secondary px-2! text-xs!"
    :class="{ 'border-accent': store.mountInfo.TrackingMode === 'King' }"
  >
    King
  </button>
</template>

<script setup>
import apiService from '@/services/apiService';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';

const store = apiStore();
const { t } = useI18n();

// Many mounts know only some of them. A backend that does not say which offers all, as before.
function canTrack(mode) {
  const modes = store.mountInfo.TrackingModes;
  return !modes?.length || modes.includes(mode);
}

async function setTrackingMode(mode) {
  //0=Sidereal, 1=Lunar, 2=Solar, 3=King, 5=Stopped
  // The mount can be parked between render and click (e.g. by a running sequence).
  if (store.mountIsParked) return;
  try {
    const response = await apiService.setTrackingMode(mode);
    if (!response.Success) return;
    console.log(t('components.mount.control.trackingMode') + ' set');
  } catch (error) {
    console.log(t('components.mount.control.errors.tracking'));
  }
}
</script>

<style scoped>
.glow-green {
  box-shadow: 0 0 10px #00ff00;
}
</style>
