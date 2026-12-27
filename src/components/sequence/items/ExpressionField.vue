<template>
  <!-- A formula or a text ("gain * 2") stays text: the steppers would replace it with a number. -->
  <div v-if="isFormula(definition)" class="seq-field-row">
    <label class="tns-label shrink-0">{{ label }}</label>
    <TextInput
      :modelValue="definition"
      inputClass="tns-input-compact ml-auto w-36 md:w-40"
      @change="saveText"
    />
  </div>
  <NumberInputPicker
    v-else
    :modelValue="numericValue"
    :label="label"
    :labelKey="labelKey"
    :inputId="labelKey"
    :min="-999999"
    :max="999999"
    :step="1"
    :decimalPlaces="2"
    @change="emit('change', String($event))"
  />
</template>

<script setup>
import { computed } from 'vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import TextInput from '@/components/helpers/TextInput.vue';
import { definitionText, isFormula } from '@/utils/sequenceExpression';

const props = defineProps({
  definition: { type: String, default: '' },
  label: { type: String, required: true },
  labelKey: { type: String, required: true },
});
const emit = defineEmits(['change']);

// NaN shows an unset value as an empty field instead of 0.
const numericValue = computed(() => parseFloat(definitionText(props.definition)));

// TextInput reports every blur, also without a change.
function saveText(text) {
  if (text !== props.definition) emit('change', text);
}
</script>
