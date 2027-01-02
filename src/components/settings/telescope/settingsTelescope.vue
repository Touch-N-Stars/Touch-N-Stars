<template>
  <div class="tns-card flex flex-col gap-2 sm:gap-3">
    <h3 class="tns-section-title">
      {{ $t('components.settings.telescope.titel') }}
    </h3>
    <div class="flex flex-row items-center justify-between w-full gap-3">
      <label for="telescope-name" class="shrink-0 text-xs text-content md:text-sm">
        {{ $t('components.settings.telescope.name') }}
      </label>
      <input
        id="telescope-name"
        v-model="telescopeName"
        type="text"
        class="tns-input w-48! min-w-0 text-xs md:text-sm"
        :class="nameStatusClass"
        @change="updateTelescopeName"
      />
    </div>
    <NumberInputPicker
      v-model="focalLength"
      :label="$t('components.camera.chip_settings.focal_length')"
      labelKey="components.camera.chip_settings.focal_length"
      :min="1"
      :max="5000"
      :step="1"
      :decimalPlaces="0"
      inputId="focal-length"
      @change="updateFocalLength"
    />
    <NumberInputPicker
      v-model="focalRatio"
      :label="$t('components.settings.telescope.focal_ratio')"
      labelKey="components.settings.telescope.focal_ratio"
      :min="1"
      :max="50"
      :step="0.1"
      :decimalPlaces="1"
      inputId="focal-ratio"
      @change="updateFocalRatio"
    />
  </div>
</template>

<script setup>
import { useProfileSetting } from '@/composables/useProfileSetting';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';

const {
  value: telescopeName,
  save: updateTelescopeName,
  glowClass: nameStatusClass,
} = useProfileSetting('TelescopeSettings-Name', { fallback: '' });
// Unset stays an empty field: a stand-in like 500 mm looks saved, and nobody corrects it when it
// happens to be right, while N.I.N.A. still has no focal length and no camera frame can be drawn.
const unsetIsEmpty = { fallback: NaN, fromProfile: (v) => (Number(v) > 0 ? Number(v) : NaN) };
const { value: focalLength, save: updateFocalLength } = useProfileSetting(
  'TelescopeSettings-FocalLength',
  unsetIsEmpty
);
const { value: focalRatio, save: updateFocalRatio } = useProfileSetting(
  'TelescopeSettings-FocalRatio',
  unsetIsEmpty
);
</script>
