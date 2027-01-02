<template>
  <div class="tns-field-row">
    <div class="flex items-center gap-1">
      <span class="text-sm text-content">{{ label }}</span>
      <InfoModal
        :title="label"
        :message="t(`components.tppa.pins_settings.help_${textKey}`)"
        size="w-5 h-5"
      />
    </div>
    <div v-if="range" class="w-36 shrink-0 md:w-40">
      <NumberInputPicker
        :modelValue="modelValue"
        :labelKey="labelKey"
        :min="range[0]"
        :max="range[1]"
        :step="range[2]"
        :decimalPlaces="range[2] < 1 ? 1 : 0"
        :useDefaultSentinel="false"
        :inputId="`tppa-${textKey}`"
        wrapperClass="w-full"
        @update:modelValue="$emit('update:modelValue', $event)"
        @change="$emit('save', $event ?? modelValue)"
      />
    </div>
    <toggleButton v-else :statusValue="modelValue" :label="label" @click="toggle" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import InfoModal from '@/components/helpers/infoModal.vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import toggleButton from '@/components/helpers/toggleButton.vue';

const props = defineProps({
  modelValue: { type: [Number, Boolean], default: null },
  // Under components.tppa.pins_settings, with its help text as help_…
  textKey: { type: String, required: true },
  // [min, max, step] of a number, a switch without
  range: { type: Array, default: null },
});
const emit = defineEmits(['update:modelValue', 'save']);

const { t } = useI18n();
const labelKey = computed(() => `components.tppa.pins_settings.${props.textKey}`);
const label = computed(() => t(labelKey.value));

function toggle() {
  emit('update:modelValue', !props.modelValue);
  emit('save', !props.modelValue);
}
</script>
