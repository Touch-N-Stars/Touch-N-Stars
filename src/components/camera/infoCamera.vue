<template>
  <div class="gap-2 grid grid-cols-2 landscape:grid-cols-3">
    <!-- The cooling first: one line for its state, then the figures, then its controls (slot) -->
    <StatusBool
      v-if="store.cameraInfo.CanSetTemperature"
      class="col-span-full"
      :state="coolerState"
      :isEnabled="cameraStore.coolingState !== 'off'"
      :enabledText="coolerStateText"
      :disabledText="$t('components.camera.cooler_off')"
    />
    <StatusString
      :isEnabled="isTemperatureEnabled"
      :Name="$t('components.camera.temperature')"
      :Value="formattedTemperature"
    />
    <StatusString
      :isEnabled="isTemperatureEnabled"
      :Name="$t('components.camera.temperature_setpoint')"
      :Value="formattedTemperatureSetpoint"
    />
    <StatusString
      class="col-span-2 landscape:col-span-1"
      :isEnabled="store.cameraInfo.CoolerOn && coolerPower !== null"
      :Name="$t('components.camera.cooler_power')"
      :Value="coolerPower ?? 0"
    />
    <div v-if="$slots.default" class="col-span-full"><slot /></div>
    <!-- Where they can be changed (slot), they are not shown a second time -->
    <StatusString
      v-if="!$slots.default || !store.cameraInfo.CanSetGain"
      :isEnabled="store.cameraInfo.Gain !== ''"
      :Name="$t('components.camera.gain')"
      :Value="store.cameraInfo.Gain"
    />
    <StatusString
      v-if="!$slots.default || !store.cameraInfo.CanSetOffset"
      :isEnabled="store.cameraInfo.CanSetOffset"
      :Name="$t('components.camera.offset')"
      :Value="store.cameraInfo.Offset"
    />
    <StatusBool
      :isEnabled="store.cameraInfo.IsExposing"
      :enabledText="$t('components.camera.capture_running')"
      :disabledText="$t('components.camera.standby')"
    />
    <StatusBool
      v-if="store.cameraInfo.HasDewHeater"
      :isEnabled="store.cameraInfo.DewHeaterOn"
      :enabledText="$t('components.camera.dew_heater_on')"
      :disabledText="$t('components.camera.dew_heater_off')"
    />
    <StatusString
      class="col-span-full"
      :isEnabled="store.cameraInfo.Name !== ''"
      :Name="$t('components.camera.name')"
      :Value="store.cameraInfo.Name"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import StatusBool from '@/components/helpers/StatusBool.vue';
import StatusString from '@/components/helpers/StatusString.vue';
import { apiStore } from '@/store/store';
import { useCameraStore } from '@/store/cameraStore';
import { coolerPowerPercent } from '@/utils/coolerPower';

// Props deklarieren
defineProps({
  showAllInfo: Boolean,
  showOnlyExposing: Boolean,
});

const store = apiStore();
const cameraStore = useCameraStore();
const { t } = useI18n();

const coolerPower = computed(() => coolerPowerPercent(store.cameraInfo.CoolerPower));

// Cooler state derived centrally in cameraStore (real NINA state on
// PINS/newer ninaAPI, heuristic otherwise).
const coolerStateText = computed(() => {
  // Cool-down target only (see cameraStore.targetTemp): the true warm-up
  // destination is not exposed by NINA.
  const target = cameraStore.targetTemp;
  const targetText = target != null && !isNaN(target) ? ` ${Math.round(target)}°C` : '';
  switch (cameraStore.coolingState) {
    case 'cooling':
      return `${t('components.camera.cooler_status_cooling')}${targetText}`;
    case 'holding':
      // A ramp that was cancelled holds a temperature on the way to the target.
      return store.cameraInfo.AtTargetTemp === false
        ? t('components.camera.cooler_on')
        : t('components.camera.cooler_status_holding');
    case 'warming':
      return t('components.camera.cooler_status_warming');
    default:
      return t('components.camera.cooler_status_off');
  }
});

const coolerState = computed(
  () => ({ off: 'idle', warming: 'warn' })[cameraStore.coolingState] ?? 'ok'
);

// Computed properties für die Temperatur
const isTemperatureEnabled = computed(() => {
  const temp = store.cameraInfo.Temperature;
  if (temp == null || isNaN(temp)) {
    return false; // Temperatur ist nicht gültig
  }
  return true; // Temperatur ist gültig
});
const formattedTemperature = computed(() => {
  const temp = store.cameraInfo.Temperature;
  if (temp == null || isNaN(temp)) {
    return 'N/A'; // Fallback zu 'N/A' bei ungültigen Werten
  }
  return temp.toFixed(2); // Formatierte Temperatur
});
const formattedTemperatureSetpoint = computed(() => {
  const temp = store.cameraInfo.TemperatureSetPoint;
  if (temp == null || isNaN(temp)) {
    return 'N/A'; // Fallback zu 'N/A' bei ungültigen Werten
  }
  return temp.toFixed(2); // Formatierte Temperatur
});
</script>
