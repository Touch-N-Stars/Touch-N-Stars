<template>
  <!-- What the next pictures are taken with. The seldom needed rest is on the camera page. -->
  <section v-if="hasAnySetting" class="flex w-full flex-col gap-2" data-testid="camera-defaults">
    <h3 class="tns-label">{{ $t('components.camera.defaults.title') }}</h3>
    <GainInput
      v-if="camera.CanSetGain"
      :class="gain.glowClass.value"
      :modelValue="gainValue"
      labelKey="components.camera.gain_iso"
      :min="camera.GainMin ?? 0"
      :max="camera.GainMax ?? 1000"
      :useDefaultSentinel="false"
      inputId="camera-default-gain"
      @change="saveGain"
    />
    <NumberInputPicker
      v-if="camera.CanSetOffset"
      :class="offset.glowClass.value"
      :modelValue="offsetValue"
      :label="$t('components.camera.offset')"
      labelKey="components.camera.offset"
      :min="camera.OffsetMin ?? 0"
      :max="camera.OffsetMax ?? 1000"
      :step="1"
      :decimalPlaces="0"
      :useDefaultSentinel="false"
      inputId="camera-default-offset"
      @change="saveOffset"
    />
    <div v-if="binningModes.length > 1" class="flex items-center justify-between gap-3">
      <label for="camera-default-binning" class="text-xs md:text-sm text-content">
        {{ $t('components.camera.binning_mode') }}
      </label>
      <select
        id="camera-default-binning"
        class="tns-select w-auto! min-w-0 max-w-[60%]"
        :value="binningValue"
        :disabled="locked"
        @change="saveBinning($event.target)"
      >
        <option v-for="mode in binningModes" :key="mode.Name" :value="mode.Name">
          {{ mode.Name }}
        </option>
      </select>
    </div>
    <div
      v-for="field in readoutFields"
      :key="field.id"
      class="flex items-center justify-between gap-3"
    >
      <label :for="`camera-default-readout-${field.id}`" class="text-xs md:text-sm text-content">
        {{ $t(field.labelKey) }}
      </label>
      <select
        :id="`camera-default-readout-${field.id}`"
        class="tns-select w-auto! min-w-0 max-w-[60%]"
        :class="readout[field.id].glowClass.value"
        :value="readoutValues[field.id]"
        :disabled="locked"
        @change="saveReadoutMode($event.target, field.types)"
      >
        <option v-for="(mode, index) in readoutModes" :key="index" :value="index">
          {{ mode }}
        </option>
      </select>
    </div>
    <p v-if="camera.IsExposing && hasLockable" class="text-sm text-status-warn">
      {{ $t('components.camera.defaults.locked') }}
    </p>
    <p v-if="error" class="text-sm text-status-danger break-words">{{ error }}</p>
    <p class="text-xs text-content-muted">{{ $t('components.camera.defaults.hint') }}</p>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import GainInput from '@/components/helpers/GainInput.vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import { useCameraDefaults } from '@/composables/useCameraDefaults';
import { useProfileSetting } from '@/composables/useProfileSetting';
import { useSettingsStore } from '@/store/settingsStore';

const settingsStore = useSettingsStore();
const {
  camera,
  gain,
  gainValue,
  offset,
  offsetValue,
  readout,
  readoutModes,
  readoutPerType,
  readoutValues,
  saveReadoutMode,
  binningModes,
  binningValue,
  saveBinning,
  saving,
  error,
} = useCameraDefaults();
// N.I.N.A. keeps a gain of its own for snapshots; the camera page sets both as well
const snapshotGain = useProfileSetting('SnapShotControlSettings-Gain');

const readoutFields = computed(() => {
  if (readoutModes.value.length < 2) return [];
  return readoutPerType.value
    ? [
        { id: 'image', labelKey: 'components.camera.readout_mode_image', types: ['image'] },
        { id: 'snapshot', labelKey: 'components.camera.readout_mode_snap', types: ['snapshot'] },
      ]
    : [
        {
          id: 'image',
          labelKey: 'components.camera.readout_mode',
          types: ['image', 'snapshot'],
        },
      ];
});
const hasLockable = computed(() => binningModes.value.length > 1 || readoutFields.value.length > 0);
const hasAnySetting = computed(
  () => camera.value.CanSetGain || camera.value.CanSetOffset || hasLockable.value
);
// The camera refuses these while it exposes
const locked = computed(() => saving.value || Boolean(camera.value.IsExposing));

async function saveGain(value) {
  if (!(await gain.save(value))) return;
  await snapshotGain.save(value);
  settingsStore.camera.gain = value;
  settingsStore.saveCameraSettings();
}

async function saveOffset(value) {
  if (!(await offset.save(value))) return;
  settingsStore.camera.offset = value;
  settingsStore.saveCameraSettings();
}
</script>
