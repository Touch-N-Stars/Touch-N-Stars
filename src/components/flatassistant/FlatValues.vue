<template>
  <!-- What every chosen filter is taken with, one line each; a tap opens all of its values -->
  <section v-if="rows.length" class="tns-card flex flex-col gap-2" data-testid="flat-values">
    <h2 class="tns-section-title">{{ $t('components.flatassistant.values.title') }}</h2>
    <button
      v-for="row in rows"
      :key="row.id ?? 'general'"
      type="button"
      class="flex min-h-touch w-full items-center gap-3 rounded-control bg-surface-2 px-3 py-2 text-left"
      @click="openId = row.id"
    >
      <span class="min-w-0 flex-1">
        <span v-if="row.name" class="block truncate text-sm font-semibold text-content">
          {{ row.name }}
        </span>
        <span class="block text-xs text-content-muted">{{ row.summary }}</span>
      </span>
      <ChevronRightIcon class="h-5 w-5 shrink-0 text-content-muted" />
    </button>
    <FlatValuesSheet
      v-if="openId !== undefined"
      :setup="setup"
      :filterId="openId"
      @close="openId = undefined"
    />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import FlatValuesSheet from './FlatValuesSheet.vue';

// useFlatSetup()
const { setup } = defineProps({ setup: { type: Object, required: true } });
const { t } = useI18n();

// undefined = closed; null is a run without a filter wheel
const openId = ref(undefined);

function summary(config) {
  const V = 'components.flatassistant.values';
  const search =
    setup.mode === 'AutoBrightness'
      ? t(`${V}.brightnessRange`, {
          time: config.exposureTime,
          min: config.minBrightness,
          max: config.maxBrightness,
        })
      : t(`${V}.exposureRange`, {
          min: config.minExposure,
          max: config.maxExposure,
        });
  return [
    search,
    t(`${V}.target`, { mean: config.histogramMean }),
    // -1 = what the camera has set
    config.gain === -1 ? '' : `${t('components.camera.gain_iso')} ${config.gain}`,
    config.binning,
  ]
    .filter(Boolean)
    .join(' · ');
}
const rows = computed(() =>
  setup.selectedIds.map((id) => ({
    id,
    name: setup.nameOf(id),
    summary: summary(setup.configOf(id)),
  }))
);
</script>
