<template>
  <!-- A number the device keeps itself, not the profile: read once, and again after every change -->
  <div class="flex min-h-touch items-center py-1">
    <NumberInputPicker
      v-model="value"
      :label="$t(labelKey)"
      :labelKey="labelKey"
      :min="0"
      :max="max"
      :step="step"
      :decimalPlaces="step < 1 ? 1 : 0"
      :useDefaultSentinel="false"
      :inputId="inputId"
      @change="save"
    />
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import { reportBackendRefusal } from '@/utils/backendErrors';

const props = defineProps({
  labelKey: { type: String, required: true },
  inputId: { type: String, required: true },
  max: { type: Number, required: true },
  step: { type: Number, default: 1 },
  // apiService methods; both resolve with { Success, Response }
  read: { type: Function, required: true },
  write: { type: Function, required: true },
});

const value = ref(0);
let latest = 0;

async function load() {
  const id = latest;
  const response = await props.read();
  // Typed on in the meantime: the answer is about an older value
  if (id !== latest || !response?.Success) return;
  value.value = Number(response.Response) || 0;
}

async function save() {
  latest++;
  reportBackendRefusal(await props.write(value.value), 'components.backendErrors.deviceSetting');
  await load();
}

onMounted(load);
</script>
