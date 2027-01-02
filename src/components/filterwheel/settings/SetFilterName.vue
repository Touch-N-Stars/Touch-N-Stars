<template>
  <div class="flex flex-row w-full items-center">
    <label class="text-sm text-content mr-10 whitespace-nowrap">
      {{ $t('components.filterwheel.settings.FilterWheelFilters.Name') }}
    </label>
    <input
      v-model="value"
      type="text"
      class="tns-input w-full"
      @input="sanitizeName"
      @change="updateSetting"
    />
  </div>
</template>

<script setup>
import { useProfileSetting } from '@/composables/useProfileSetting';
import { cleanFilterName } from '@/utils/filterList';

const props = defineProps({
  modelValue: {
    type: String,
    required: true,
  },
  settingKey: {
    type: String,
    required: true,
  },
});

// The caller passes the name from its filter entry; the input follows it until edited.
const { value, save } = useProfileSetting(() => props.settingKey, {
  source: () => props.modelValue,
});

function sanitizeName(event) {
  // Not while a character is still being composed (Japanese, Korean, Chinese)
  if (!event.isComposing) value.value = cleanFilterName(event.target.value);
}

function updateSetting() {
  save(cleanFilterName(value.value).trim());
}
</script>
