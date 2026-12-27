<template>
  <div v-if="loading" class="flex items-center justify-center py-8">
    <Spinner class="text-accent" />
  </div>
  <div v-else class="flex w-full flex-col gap-4">
    <section>
      <h3 class="tns-section-title mb-1">{{ t(`${S}.camera_settings`) }}</h3>
      <p class="tns-label mb-2">{{ t(`${S}.camera_settings_hint`) }}</p>
      <div class="tns-card flex flex-col gap-2 p-3">
        <NumberInputPicker
          v-model="own.ExposureTime"
          :label="t(`${S}.exposure_time`)"
          :labelKey="`${S}.exposure_time`"
          :min="0.1"
          :max="999"
          :step="0.1"
          :decimalPlaces="1"
          inputId="tppa-exposure-time"
        />
        <NumberInputPicker
          v-model="own.Gain"
          :label="t(`${S}.gain`)"
          :labelKey="`${S}.gain`"
          :min="0"
          :max="9999"
          :step="1"
          :decimalPlaces="0"
          inputId="tppa-gain"
        />
        <TppaBinningSelect />
        <div v-if="store.filterInfo.Connected" class="tns-field-row">
          <label for="tppa-filter" class="text-sm text-content">{{ t(`${S}.filter`) }}</label>
          <select id="tppa-filter" v-model="own.Filter" class="tns-select w-36! md:w-40!">
            <option :value="null">{{ t(`${S}.filter_default`) }}</option>
            <option
              v-for="filter in store.filterInfo.AvailableFilters"
              :key="filter.Id"
              :value="filter.Name"
            >
              {{ filter.Name }}
            </option>
          </select>
        </div>
      </div>
    </section>

    <section>
      <h3 class="tns-section-title mb-2">{{ t(`${S}.start`) }}</h3>
      <div class="tns-card flex flex-col gap-3 p-3">
        <div v-if="canManual" class="tns-field-row">
          <div>
            <p class="text-sm text-content">{{ t(`${S}.byHand`) }}</p>
            <p class="tns-label">{{ t(`${S}.byHandHint`) }}</p>
          </div>
          <toggleButton
            :statusValue="own.ManualMode"
            :label="t(`${S}.byHand`)"
            @click="own.ManualMode = !own.ManualMode"
          />
        </div>
        <!-- By hand it always starts where the telescope points -->
        <div v-if="!own.ManualMode" class="tns-field-row">
          <div>
            <p class="text-sm text-content">{{ t(`${S}.fromHere`) }}</p>
            <p class="tns-label">{{ t(`${S}.fromHereHint`) }}</p>
          </div>
          <toggleButton
            :statusValue="own.StartFromCurrentPosition"
            :label="t(`${S}.fromHere`)"
            @click="own.StartFromCurrentPosition = !own.StartFromCurrentPosition"
          />
        </div>
        <div v-if="!store.isPINS && !own.ManualMode" class="tns-field-row">
          <p class="text-sm text-content">{{ t(`${S}.DirectionEast`) }}</p>
          <toggleButton
            :statusValue="own.EastDirection"
            :label="t(`${S}.DirectionEast`)"
            @click="own.EastDirection = !own.EastDirection"
          />
        </div>
      </div>
    </section>

    <section>
      <h3 class="tns-section-title mb-2">{{ t(`${S}.finish`) }}</h3>
      <div class="tns-card flex flex-col gap-3 p-3">
        <div class="tns-field-row">
          <div>
            <p class="text-sm text-content">{{ t(`${S}.autoFinish`) }}</p>
            <p class="tns-label">{{ t(`${S}.autoFinishHint`) }}</p>
          </div>
          <toggleButton
            :statusValue="tolerance > 0"
            :label="t(`${S}.autoFinish`)"
            data-testid="tppa-auto-finish"
            @click="saveTolerance(tolerance > 0 ? 0 : DEFAULT_TOLERANCE)"
          />
        </div>
        <NumberInputPicker
          v-if="tolerance > 0"
          v-model="tolerance"
          :label="t(`${S}.finishBelow`)"
          :labelKey="`${S}.finishBelow`"
          :min="0.1"
          :max="60"
          :step="0.1"
          :decimalPlaces="1"
          inputId="tppa-finish-below"
          @change="saveTolerance($event ?? tolerance)"
        />
      </div>
    </section>

    <template v-if="store.isPINS">
      <section>
        <h3 class="tns-section-title mb-2">{{ t(`${S}.measurement`) }}</h3>
        <div class="tns-card flex flex-col gap-2 p-3">
          <TppaOption
            v-for="option in MEASUREMENT"
            :key="option.name"
            v-bind="option"
            v-model="options[option.name]"
            @save="save(option.name, $event)"
          />
        </div>
      </section>

      <section class="tns-card p-3">
        <button
          type="button"
          class="flex min-h-touch w-full items-center justify-between gap-3 text-left font-semibold text-content"
          :aria-expanded="showAdvanced"
          @click="showAdvanced = !showAdvanced"
        >
          {{ t(`${S}.advanced`) }}
          <ChevronDownIcon
            class="size-5 shrink-0 text-content-muted transition-transform"
            :class="{ 'rotate-180': showAdvanced }"
          />
        </button>
        <div v-if="showAdvanced" class="mt-2 flex flex-col gap-2 border-t border-line pt-3">
          <TppaOption
            v-for="option in ADVANCED"
            :key="option.name"
            v-bind="option"
            v-model="options[option.name]"
            @save="save(option.name, $event)"
          />
          <button type="button" class="tns-btn-secondary mt-2" @click="reset">
            {{ t('components.tppa.pins_settings.reset') }}
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import toggleButton from '@/components/helpers/toggleButton.vue';
import TppaBinningSelect from '@/components/tppa/TppaBinningSelect.vue';
import TppaOption from '@/components/tppa/TppaOption.vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useTppaStore } from '@/store/tppaStore';

const S = 'components.tppa.settings';
// The plugin's own options, which only PINS lets one change. A range makes a number of it.
const MEASUREMENT = [
  { name: 'DefaultTargetDistance', textKey: 'default_target_distance', range: [1, 360, 1] },
  { name: 'DefaultEastDirection', textKey: 'default_east_direction' },
];
const ADVANCED = [
  { name: 'DefaultMoveRate', textKey: 'default_move_rate', range: [0.1, 100, 0.1] },
  { name: 'MoveTimeoutFactor', textKey: 'move_timeout_factor', range: [0.1, 100, 0.1] },
  { name: 'DefaultSearchRadius', textKey: 'default_search_radius', range: [0.1, 360, 0.1] },
  { name: 'DefaultAzimuthOffset', textKey: 'default_azimuth_offset', range: [-360, 360, 0.1] },
  { name: 'DefaultAltitudeOffset', textKey: 'default_altitude_offset', range: [-360, 360, 0.1] },
  { name: 'AutomatedAdjustmentSettleTime', textKey: 'settle_time', range: [0, 300, 0.1] },
  { name: 'RefractionAdjustment', textKey: 'refraction_adjustment' },
  { name: 'StopTrackingWhenDone', textKey: 'stop_tracking_when_done' },
  { name: 'AutoPause', textKey: 'auto_pause' },
  { name: 'LogError', textKey: 'log_error' },
];

// In arcminutes, what the page calls good
const DEFAULT_TOLERANCE = 1;

const { t } = useI18n();
const store = apiStore();
const tppaStore = useTppaStore();
const own = computed(() => tppaStore.settings);
const canManual = computed(() =>
  store.checkVersionNewerOrEqual(store.currentApiVersion, '2.2.10.0')
);

const showAdvanced = ref(false);
const loading = ref(store.isPINS);
const options = ref({
  DefaultMoveRate: 3,
  DefaultEastDirection: true,
  MoveTimeoutFactor: 2,
  DefaultTargetDistance: 10,
  DefaultSearchRadius: 10,
  DefaultAzimuthOffset: 1,
  DefaultAltitudeOffset: 2,
  AlignmentTolerance: 0,
  RefractionAdjustment: false,
  StopTrackingWhenDone: true,
  AutomatedAdjustmentSettleTime: 2,
  AutoPause: false,
  LogError: false,
});

// PINS keeps it with the plugin's options, for NINA it is one of the app's settings
const tolerance = computed({
  get: () => (store.isPINS ? options.value : own.value).AlignmentTolerance ?? 0,
  set: (value) => {
    (store.isPINS ? options.value : own.value).AlignmentTolerance = value;
  },
});
function saveTolerance(value) {
  tolerance.value = value;
  if (store.isPINS) save('AlignmentTolerance', value);
}

async function load() {
  const data = await apiService.getTppaOptions();
  if (!data?.Success) return;
  for (const [key, entry] of Object.entries(data.Options ?? {})) options.value[key] = entry.Value;
}

async function save(name, value) {
  await apiService.postTppaOptions({ [name]: value });
}

async function reset() {
  await apiService.postTppaReset();
  await load();
}

onMounted(async () => {
  if (!store.isPINS) return;
  await load();
  loading.value = false;
});
</script>
