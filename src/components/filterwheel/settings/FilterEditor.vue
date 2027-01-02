<template>
  <div class="flex flex-col gap-3 pb-4">
    <SetFilterName :modelValue="filter.Name ?? ''" :settingKey="`${path}-Name`" />
    <SettingInput
      labelKey="components.filterwheel.settings.FilterWheelFilters.FocusOffset"
      :settingKey="`${path}-FocusOffset`"
      :modelValue="Number(filter.FocusOffset) || 0"
      :min="-999999"
      :max="999999"
    />
    <div class="flex flex-col items-end gap-2">
      <!-- Empty means the general time, which then stands in the field as a hint -->
      <NumberInputPicker
        v-model="exposure"
        :label="$t('components.filterwheel.settings.FilterWheelFilters.AutoFocusExposureTime')"
        labelKey="components.filterwheel.settings.FilterWheelFilters.AutoFocusExposureTime"
        :min="0"
        :max="9999"
        :step="1"
        :defaultValue="defaultExposure"
        :useDefaultSentinel="true"
        :inputId="`filter-exposure-${index}`"
        @change="saveExposure"
        @focus="focused = true"
        @blur="onBlur"
      />
      <button
        v-if="hasOwnExposure(filter)"
        type="button"
        class="tns-btn-ghost"
        :data-testid="`filter-default-${index}`"
        @click="saveExposure(USE_DEFAULT)"
      >
        {{ $t('components.filterwheel.settings.useDefault') }}
      </button>
    </div>
    <div v-if="slots.length > 1" class="flex flex-col gap-1">
      <label class="tns-field-row text-sm text-content">
        {{ $t('components.filterwheel.settings.FilterWheelFilters.Position') }}
        <select
          :value="index"
          class="tns-select w-40!"
          :disabled="busy || Boolean(lockReason)"
          :data-testid="`filter-slot-${index}`"
          @change="chooseSlot"
        >
          <option v-for="slot in slots" :key="slot.index" :value="slot.index">
            {{ slot.filter.Position + 1 }} · {{ slot.filter.Name }}
          </option>
        </select>
      </label>
      <p v-if="lockReason" class="text-xs text-content-muted">
        {{ lockReason }}
      </p>
    </div>
    <button type="button" class="tns-btn-danger" :disabled="busy" @click="$emit('remove')">
      {{ $t('components.RemoveFilter.confirmTitle') }}
    </button>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import SettingInput from '@/components/helpers/settings/UpdateProfileNumber.vue';
import { useProfileSetting } from '@/composables/useProfileSetting';
import { apiStore } from '@/store/store';
import { hasOwnExposure } from '@/utils/filterList';
import SetFilterName from './SetFilterName.vue';

const USE_DEFAULT = -1;

const props = defineProps({
  filter: { type: Object, required: true },
  // Place in the list of the profile, see filterEntries()
  index: { type: Number, required: true },
  busy: { type: Boolean, default: false },
  // All entries, see filterEntries(); choosing one swaps the places
  slots: { type: Array, default: () => [] },
  // Why the place cannot be changed right now, empty when it can
  lockReason: { type: String, default: '' },
});
const emit = defineEmits(['remove', 'swap']);

const store = apiStore();
const path = computed(() => `FilterWheelSettings-FilterWheelFilters-${props.index}`);
const defaultExposure = computed(
  () => Number(store.profileInfo?.FocuserSettings?.AutoFocusExposureTime) || null
);

const focused = ref(false);
const { value: exposure, save: saveExposure } = useProfileSetting(
  () => `${path.value}-AutoFocusExposureTime`,
  {
    source: () => (hasOwnExposure(props.filter) ? props.filter.AutoFocusExposureTime : USE_DEFAULT),
    hold: () => focused.value,
  }
);

// The list shows the outcome; until then the filter stays where it is
function chooseSlot(event) {
  const other = Number(event.target.value);
  event.target.value = props.index;
  emit('swap', other);
}

// Clearing the field reports no change of its own
function onBlur() {
  focused.value = false;
  if (exposure.value === USE_DEFAULT && hasOwnExposure(props.filter)) saveExposure(USE_DEFAULT);
}
</script>
