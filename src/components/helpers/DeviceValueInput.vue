<template>
  <NumberInputPicker
    v-model="localValue"
    :labelKey="labelKey"
    :min="min"
    :max="max"
    :step="step"
    :decimalPlaces="decimalPlaces"
    :useDefaultSentinel="false"
    :inputId="inputId"
    @change="emitValue"
    @focus="editing = true"
    @blur="onBlur"
  />
</template>
<script setup>
// A number that shows what the device reports and sends what is typed.
import { ref, useId, watch } from 'vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';

const emit = defineEmits(['set']);
const props = defineProps({
  storeValue: { type: Number, required: true },
  min: { type: Number, required: true },
  max: { type: Number, required: true },
  step: { type: Number, default: 1 },
  decimalPlaces: { type: Number, default: 2 },
  labelKey: { type: String, required: true },
  idPrefix: { type: String, required: true },
});
const inputId = `${props.idPrefix}-${useId()}`;
const localValue = ref(props.storeValue);
const editing = ref(false);
let changed = false;

function emitValue() {
  changed = editing.value;
  emit('set', localValue.value);
}

// The value also changes elsewhere (N.I.N.A., the device itself), but not below the typing finger
watch(
  () => props.storeValue,
  (value) => {
    if (!editing.value) localValue.value = value;
  }
);

function onBlur() {
  editing.value = false;
  // What was typed is on its way; without that, show what came in meanwhile
  if (!changed) localValue.value = props.storeValue;
  changed = false;
}
</script>
