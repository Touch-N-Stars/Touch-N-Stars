<template>
  <!-- The exposures N.I.N.A. learned for flats: one line each, a tap opens the values -->
  <section class="tns-card flex flex-col gap-2" data-testid="trained-flats">
    <h2 class="tns-section-title">{{ $t('components.flat.settings.trainedSettings.title') }}</h2>
    <p v-if="loaded && !settings.length" class="text-sm text-content-muted">
      {{ $t('components.flat.settings.trainedSettings.empty') }}
    </p>
    <ul v-if="settings.length" class="divide-y divide-line">
      <li v-for="(setting, index) in settings" :key="index">
        <button
          type="button"
          class="flex min-h-touch w-full items-center gap-3 py-2 text-left"
          :aria-expanded="openIndex === index"
          @click="openIndex = openIndex === index ? null : index"
        >
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold text-content break-words">
              {{ filterName(setting.Filter) }}
            </span>
            <span class="block text-xs text-content-muted tabular-nums">{{
              summary(setting)
            }}</span>
          </span>
          <ChevronDownIcon
            class="h-5 w-5 shrink-0 text-content-faint transition-transform"
            :class="{ 'rotate-180': openIndex === index }"
          />
        </button>
        <div v-if="openIndex === index" class="flex flex-col gap-3 pb-4">
          <label class="tns-field-row text-sm text-content">
            {{ $t('components.flat.settings.trainedSettings.filter') }}
            <select
              v-model="setting.Filter"
              class="tns-select w-auto!"
              @change="saveSetting(index)"
            >
              <option :value="-1">
                {{ $t('components.flat.settings.trainedSettings.noFilter') }}
              </option>
              <option v-for="filter in filters" :key="filter.Position" :value="filter.Position">
                {{ filter.Name }}
              </option>
            </select>
          </label>
          <label class="tns-field-row text-sm text-content">
            {{ $t('components.flat.settings.trainedSettings.binning') }}
            <select
              v-model="setting.BinningName"
              class="tns-select w-auto!"
              @change="saveSetting(index)"
            >
              <option v-for="binning in BINNINGS" :key="binning" :value="binning">
                {{ binning }}
              </option>
            </select>
          </label>
          <NumberInputPicker
            v-model="setting.Time"
            :label="$t('components.flat.settings.trainedSettings.time')"
            labelKey="components.flat.settings.trainedSettings.time"
            :min="0"
            :max="3600"
            :step="0.01"
            :decimalPlaces="2"
            :useDefaultSentinel="false"
            :inputId="`trained-time-${index}`"
            @change="saveSetting(index)"
          />
          <NumberInputPicker
            v-model="setting.Brightness"
            :label="$t('components.flat.settings.trainedSettings.brightness')"
            labelKey="components.flat.settings.trainedSettings.brightness"
            :min="store.flatdeviceInfo.MinBrightness || 0"
            :max="store.flatdeviceInfo.MaxBrightness || 65535"
            :step="1"
            :decimalPlaces="0"
            :useDefaultSentinel="false"
            :inputId="`trained-brightness-${index}`"
            @change="saveSetting(index)"
          />
          <NumberInputPicker
            v-model="setting.Gain"
            :label="$t('components.flat.settings.trainedSettings.gain')"
            labelKey="components.flat.settings.trainedSettings.gain"
            :min="-1"
            :max="10000"
            :step="1"
            :decimalPlaces="0"
            :useDefaultSentinel="false"
            :inputId="`trained-gain-${index}`"
            @change="saveSetting(index)"
          />
          <NumberInputPicker
            v-model="setting.Offset"
            :label="$t('components.flat.settings.trainedSettings.offset')"
            labelKey="components.flat.settings.trainedSettings.offset"
            :min="-1"
            :max="10000"
            :step="1"
            :decimalPlaces="0"
            :useDefaultSentinel="false"
            :inputId="`trained-offset-${index}`"
            @change="saveSetting(index)"
          />
          <button type="button" class="tns-btn-danger" @click="removeSetting(index)">
            {{ $t('common.delete') }}
          </button>
        </div>
      </li>
    </ul>
    <button type="button" class="tns-btn-secondary" @click="addSetting">
      <PlusIcon class="h-5 w-5 shrink-0" />
      {{ $t('components.flat.settings.trainedSettings.add') }}
    </button>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon, PlusIcon } from '@heroicons/vue/24/outline';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { reportBackendRefusal } from '@/utils/backendErrors';

const BINNINGS = ['1x1', '2x2', '3x3', '4x4'];
const ERROR_KEY = 'components.backendErrors.deviceSetting';

const { t } = useI18n();
const store = apiStore();
const toastStore = useToastStore();
const settings = ref([]);
const loaded = ref(false);
const openIndex = ref(null);

const filters = computed(() => store.profileInfo?.FilterWheelSettings?.FilterWheelFilters ?? []);

const filterName = (position) =>
  filters.value.find((filter) => filter.Position === position)?.Name ??
  t('components.flat.settings.trainedSettings.noFilter');

const summary = (setting) =>
  [
    `${setting.Time} s`,
    `${t('components.flat.settings.trainedSettings.brightness')} ${setting.Brightness}`,
    setting.BinningName,
  ].join(' · ');

async function load() {
  const response = await apiService.getTrainedFlatSettings();
  if (!response?.Success || !Array.isArray(response.Response)) return;
  settings.value = response.Response.map(({ Filter, Binning, Gain, Offset, Brightness, Time }) => ({
    Filter,
    BinningName: Binning ? `${Binning.X}x${Binning.Y}` : '1x1',
    Gain,
    Offset,
    Brightness,
    Time,
  }));
  loaded.value = true;
}

async function addSetting() {
  if (reportBackendRefusal(await apiService.addTrainedFlatSetting(), ERROR_KEY)) return;
  const before = settings.value.length;
  await load();
  if (settings.value.length > before) openIndex.value = settings.value.length - 1;
}

async function saveSetting(index) {
  const { Filter, BinningName, Gain, Offset, Brightness, Time } = settings.value[index];
  const response = await apiService.updateTrainedFlatSetting(
    index,
    Filter,
    BinningName,
    Gain,
    Offset,
    Brightness,
    Time
  );
  if (reportBackendRefusal(response, ERROR_KEY)) await load();
}

async function removeSetting(index) {
  const confirmed = await toastStore.showConfirmation(
    t('components.flat.settings.trainedSettings.confirmTitle'),
    t('components.flat.settings.trainedSettings.confirmMessage'),
    t('common.delete'),
    t('common.cancel')
  );
  if (!confirmed) return;
  if (reportBackendRefusal(await apiService.removeTrainedFlatSetting(index), ERROR_KEY)) return;
  openIndex.value = null;
  await load();
}

onMounted(load);
</script>
