<template>
  <section class="tns-card py-2!" data-testid="dome-geometry">
    <button
      type="button"
      class="flex min-h-touch w-full items-center justify-between gap-3 text-left text-sm font-semibold text-content"
      :aria-expanded="isOpen"
      :aria-controls="contentId"
      @click="isOpen = !isOpen"
    >
      {{ $t('components.dome.geometry.title') }}
      <ChevronDownIcon
        class="h-5 w-5 shrink-0 text-content-muted transition-transform"
        :class="{ 'rotate-180': isOpen }"
      />
    </button>
    <div v-if="isOpen" :id="contentId" class="flex flex-col gap-2 pb-1">
      <p class="text-xs text-content-muted">{{ $t('components.dome.geometry.hint') }}</p>
      <SettingInput
        v-for="{ name, text, ...range } in FIELDS"
        :key="name"
        :labelKey="`components.dome.geometry.${text}`"
        :helpKey="`components.dome.geometry.${text}_help`"
        :settingKey="`DomeSettings-${name}`"
        :modelValue="settings[name] ?? 0"
        v-bind="range"
      />
    </div>
  </section>
</template>

<script setup>
import { computed, ref, useId } from 'vue';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import SettingInput from '@/components/helpers/settings/UpdateProfileNumber.vue';
import { apiStore } from '@/store/store';
import { lacksDomeRadius } from '@/utils/domeState';

// What N.I.N.A. needs to know to bring the opening in front of the telescope. Lengths in mm.
const LENGTH = { min: 0, max: 100000, step: 10 };
const OFFSET = { ...LENGTH, min: -100000 };
const FIELDS = [
  { name: 'DomeRadius_mm', text: 'radius', ...LENGTH },
  { name: 'GemAxis_mm', text: 'gem_axis', ...LENGTH },
  { name: 'LateralAxis_mm', text: 'lateral_axis', ...OFFSET },
  { name: 'ScopePositionEastWest_mm', text: 'east_west', ...OFFSET },
  { name: 'ScopePositionNorthSouth_mm', text: 'north_south', ...OFFSET },
  { name: 'ScopePositionUpDown_mm', text: 'up_down', ...OFFSET },
  { name: 'AzimuthTolerance_degrees', text: 'tolerance', min: 0, max: 180, step: 0.5 },
];

const store = apiStore();
const settings = computed(() => store.profileInfo?.DomeSettings ?? {});
// Open at once when the most important one is missing
const isOpen = ref(lacksDomeRadius(settings.value));
const contentId = useId();
</script>
