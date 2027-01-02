<template>
  <Modal show sheet maxWidth="max-w-lg" bodyMaxHeight="max-h-[70dvh]" @close="$emit('close')">
    <template #header>
      <h2 class="min-w-0 truncate text-lg font-bold">
        {{ setup.nameOf(filterId) || $t('components.flatassistant.values.title') }}
      </h2>
    </template>
    <template #body>
      <div class="flex w-full flex-col gap-2" data-testid="flat-values-sheet">
        <template v-for="field in setup.fields" :key="field">
          <div v-if="choices[field]" class="tns-field-row">
            <label :for="`flat-${field}`" class="text-xs text-content md:text-sm">
              {{ $t(LABELS[field]) }}
            </label>
            <select
              :id="`flat-${field}`"
              class="tns-select w-36! md:w-40!"
              :value="config[field]"
              @change="setup.setValue(filterId, field, choices[field].read($event.target.value))"
            >
              <option v-for="value in choices[field].values" :key="value" :value="value">
                {{ value === -1 ? '–' : value }}
              </option>
            </select>
          </div>
          <NumberInputPicker
            v-else-if="field !== 'binning'"
            :modelValue="config[field]"
            :label="$t(LABELS[field])"
            :labelKey="LABELS[field]"
            v-bind="RANGES[field] ?? brightnessRange"
            :inputId="`flat-${field}`"
            @update:modelValue="setup.setValue(filterId, field, $event)"
          />
        </template>
        <p class="text-xs text-content-muted">
          {{ $t('components.flatassistant.values.toleranceHint', bounds) }}
        </p>
        <button
          v-if="setup.selectedIds.length > 1"
          type="button"
          class="tns-btn-secondary mt-1"
          @click="copy"
        >
          <CheckIcon v-if="copied" class="h-5 w-5 shrink-0 text-status-ok" />
          {{ $t(`components.flatassistant.values.${copied ? 'copied' : 'copy'}`) }}
        </button>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { CheckIcon } from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import { apiStore } from '@/store/store';
import { flatLevelBounds } from '@/utils/flatAssistant';

const { setup, filterId } = defineProps({
  // useFlatSetup()
  setup: { type: Object, required: true },
  // null without a filter wheel
  filterId: { type: Number, default: null },
});
defineEmits(['close']);

const store = apiStore();
const config = computed(() => setup.configOf(filterId));

const F = 'components.flatassistant';
const LABELS = {
  count: `${F}.count`,
  exposureTime: `${F}.exposure_time`,
  minExposure: `${F}.min_exposure_time`,
  maxExposure: `${F}.max_exposure_time`,
  brightness: `${F}.brightness`,
  minBrightness: `${F}.min_brightness`,
  maxBrightness: `${F}.max_brightness`,
  histogramMean: `${F}.histogram_mean_target`,
  meanTolerance: `${F}.mean_tolerance`,
  gain: 'components.camera.gain_iso',
  offset: 'components.camera.offset',
  binning: 'components.camera.binning_mode',
};
const whole = (min, max) => ({ min, max, step: 1, decimalPlaces: 0 });
const RANGES = {
  count: whole(1, 999),
  exposureTime: { min: 0.001, max: 3600, step: 0.1, decimalPlaces: 3 },
  minExposure: { min: 0.001, max: 3600, step: 0.01, decimalPlaces: 3 },
  maxExposure: { min: 0.001, max: 3600, step: 1, decimalPlaces: 3 },
  histogramMean: whole(1, 100),
  meanTolerance: whole(1, 100),
  gain: whole(0, 9999),
  offset: whole(0, 9999),
};
const brightnessRange = computed(() =>
  whole(store.flatdeviceInfo?.MinBrightness || 0, store.flatdeviceInfo?.MaxBrightness || 65535)
);

// The fields with a fixed list; the current value belongs to it even if the camera does not name it
const choices = computed(() => {
  const list = (field, values, read) =>
    values.length
      ? { [field]: { values: [...new Set([config.value[field], ...values])], read } }
      : {};
  const modes = (store.cameraInfo?.BinningModes ?? []).map((mode) => mode.Name);
  return {
    ...list('gain', store.cameraInfo?.Gains ?? [], Number),
    ...list('binning', modes.length > 1 ? modes : [], String),
  };
});

const bounds = computed(() => {
  const { low, high } = flatLevelBounds(config.value.histogramMean, config.value.meanTolerance);
  const percent = (value) => Number((value * 100).toFixed(1));
  return { low: percent(low), high: percent(high) };
});

const copied = ref(false);
function copy() {
  setup.copyToSelected(filterId);
  copied.value = true;
}
watch(config, (next, previous) => {
  if (JSON.stringify(next) !== JSON.stringify(previous)) copied.value = false;
});
</script>
