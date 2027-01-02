<template>
  <div v-if="store.cameraInfo?.Connected && hasAnySetting" class="flex flex-col gap-2">
    <!-- Collapsed to one summary line, like the details of a plan exposure -->
    <button
      type="button"
      class="w-full min-h-touch flex items-center gap-2 text-left text-xs text-content-muted hover:text-content"
      :aria-expanded="open"
      data-haptic="none"
      @click="open = !open"
    >
      <ChevronRightIcon
        class="w-4 h-4 shrink-0 transition-transform duration-200"
        :class="{ 'rotate-90': open }"
      />
      <span class="shrink-0 font-semibold text-content">
        {{ t('components.simpleMode.camera.title') }}
      </span>
      <span class="min-w-0 flex-1 truncate">{{ summary }}</span>
    </button>

    <template v-if="open">
      <p class="text-xs text-content-faint">{{ t('components.simpleMode.camera.hint') }}</p>

      <GainInput
        v-if="store.cameraInfo.CanSetGain"
        :class="gain.glowClass.value"
        :modelValue="gainValue"
        labelKey="components.camera.gain_iso"
        :min="store.cameraInfo.GainMin ?? 0"
        :max="store.cameraInfo.GainMax ?? 1000"
        :useDefaultSentinel="false"
        inputId="simple-camera-gain"
        @change="gain.save($event)"
      />

      <NumberInputPicker
        v-if="store.cameraInfo.CanSetOffset"
        :class="offset.glowClass.value"
        :modelValue="offsetValue"
        :label="t('components.camera.offset')"
        labelKey="components.camera.offset"
        :min="store.cameraInfo.OffsetMin ?? 0"
        :max="store.cameraInfo.OffsetMax ?? 1000"
        :step="1"
        :decimalPlaces="0"
        :useDefaultSentinel="false"
        inputId="simple-camera-offset"
        @change="offset.save($event)"
      />

      <div v-if="readoutModes.length > 1" class="flex items-center gap-3">
        <label for="simple-camera-readout" class="shrink-0 text-xs md:text-sm text-content">
          {{ t('components.camera.readout_mode') }}
        </label>
        <select
          id="simple-camera-readout"
          class="tns-select ml-auto w-auto! min-w-0 max-w-[60%]"
          :class="readoutGlow"
          :value="readoutValue"
          :disabled="readoutSaving || store.cameraInfo.IsExposing"
          @change="saveReadoutMode($event.target, ['image', 'snapshot'])"
        >
          <option v-for="(mode, index) in readoutModes" :key="index" :value="index">
            {{ mode }}
          </option>
        </select>
      </div>

      <p v-if="errorMessage" class="text-sm text-status-danger break-words">
        {{ errorMessage }}
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useCameraDefaults } from '@/composables/useCameraDefaults';
import GainInput from '@/components/helpers/GainInput.vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';

/**
 * The camera's default gain, offset and readout mode on the simple mode home page. Snapshots get
 * the same readout mode as the plan - a beginner should not have to tell the two apart; the camera
 * page and the camera sheet keep them apart.
 */
const { t } = useI18n();
const store = apiStore();
const {
  camera,
  gain,
  gainValue,
  offset,
  offsetValue,
  readout,
  readoutModes,
  readoutValues,
  saveReadoutMode,
  saving: readoutSaving,
  cameraError: readoutError,
  error: errorMessage,
} = useCameraDefaults();

const open = ref(false);
const readoutValue = computed(() => readoutValues.value.image);
const hasAnySetting = computed(
  () => camera.value.CanSetGain || camera.value.CanSetOffset || readoutModes.value.length > 1
);

const summary = computed(() =>
  [
    camera.value.CanSetGain && `${t('components.sequence.simple.gainShort')} ${gainValue.value}`,
    camera.value.CanSetOffset &&
      `${t('components.sequence.simple.offsetShort')} ${offsetValue.value}`,
    readoutModes.value.length > 1 && readoutModes.value[readoutValue.value],
  ]
    .filter(Boolean)
    .join(' · ')
);

const readoutGlow = computed(
  () => readout.image.glowClass.value || (readoutError.value ? 'glow-red' : '')
);
</script>
