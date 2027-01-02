<template>
  <section v-if="panel.SupportsOnOff || dimmable" class="tns-card flex flex-col gap-3">
    <div v-if="panel.SupportsOnOff" class="tns-field-row min-h-touch">
      <span class="text-lg font-semibold text-content">{{ $t('components.flat.light') }}</span>
      <toggleButton
        :label="$t('components.flat.light')"
        :status-value="toggles.shown('light', panel.LightOn)"
        :pending="toggles.isPending('light')"
        data-testid="flat-light"
        @update:status-value="toggleLight"
      />
    </div>
    <template v-if="dimmable">
      <div class="tns-field-row">
        <span class="min-w-0 text-sm text-content">
          {{ $t('components.flat.settings.trainedSettings.brightness') }}
          <span class="text-xs text-content-muted tabular-nums">{{ min }}–{{ max }}</span>
        </span>
        <DeviceValueInput
          class="w-auto! shrink-0"
          labelKey="components.flat.settings.trainedSettings.brightness"
          idPrefix="flat-brightness"
          :storeValue="shown"
          :min="min"
          :max="max"
          :decimalPlaces="0"
          @set="setBrightness"
        />
      </div>
      <input
        type="range"
        class="h-touch w-full accent-accent"
        :min="min"
        :max="max"
        :value="shown"
        :aria-label="$t('components.flat.settings.trainedSettings.brightness')"
        data-testid="flat-brightness-slider"
        @input="wanted = Number($event.target.value)"
        @change="setBrightness(Number($event.target.value))"
      />
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import DeviceValueInput from '@/components/helpers/DeviceValueInput.vue';
import toggleButton from '@/components/helpers/toggleButton.vue';
import { useDeviceToggles } from '@/composables/useDeviceToggles';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { canSetBrightness } from '@/utils/flatPanel';

// As long as useDeviceToggles() waits: slow serial devices take that long to report a new value
const CONFIRM_MS = 15000;

const store = apiStore();
const toggles = useDeviceToggles('flatdevice', 'components.backendErrors.flatLight');

const panel = computed(() => store.flatdeviceInfo);
const dimmable = computed(() => canSetBrightness(panel.value));
const min = computed(() => panel.value.MinBrightness ?? 0);
const max = computed(() => panel.value.MaxBrightness);

// The value asked for, shown until the panel reports it
const wanted = ref(null);
const shown = computed(() => wanted.value ?? panel.value.Brightness ?? 0);
let timer = null;
const settle = () => {
  clearTimeout(timer);
  wanted.value = null;
};
watch(
  () => panel.value.Brightness,
  (brightness) => {
    if (brightness === wanted.value) settle();
  }
);
onBeforeUnmount(() => clearTimeout(timer));

function toggleLight() {
  return toggles.toggle(
    'light',
    () => store.flatdeviceInfo.LightOn,
    (on) => apiService.flatdeviceSetLight(on)
  );
}

async function setBrightness(value) {
  const brightness = Math.min(max.value, Math.max(min.value, Math.round(value)));
  if (!Number.isFinite(brightness)) return;
  clearTimeout(timer);
  wanted.value = brightness;
  timer = setTimeout(settle, CONFIRM_MS);
  const response = await apiService.flatdeviceSetBrightness(brightness);
  // A later value may already be on its way
  if (reportBackendRefusal(response, 'components.backendErrors.flatBrightness')) {
    if (wanted.value === brightness) settle();
  }
}
</script>
