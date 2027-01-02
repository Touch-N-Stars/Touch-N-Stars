<template>
  <div class="flex flex-col gap-2">
    <div class="tns-field-row min-h-touch">
      <span class="min-w-0 text-sm font-medium text-content">
        {{ $t('components.focuser.settings.UseFilterWheelOffsets') }}
      </span>
      <toggleButton
        :label="$t('components.focuser.settings.UseFilterWheelOffsets')"
        :status-value="Boolean(isEnabled)"
        @update:status-value="save"
      />
    </div>
    <p v-if="!isEnabled" class="text-xs text-content-muted">
      {{ $t('components.focuser.settings.filterOffsetsOff') }}
    </p>
    <label
      v-else-if="filters.length > 0"
      class="tns-field-row min-h-touch text-sm font-medium text-content"
    >
      {{ $t('components.focuser.settings.AutoFocusFilter') }}
      <select
        :value="shownIndex"
        class="tns-select w-40!"
        :disabled="wantedIndex !== null"
        @change="updateAutoFocusFilter(Number($event.target.value))"
      >
        <option :value="-1">{{ $t('components.focuser.settings.AutoFocusFilterNone') }}</option>
        <option v-for="(filter, index) in filters" :key="index" :value="index">
          {{ filter.Name }}
        </option>
      </select>
    </label>
  </div>
</template>
<script setup>
import { computed, ref } from 'vue';
import { apiStore } from '@/store/store';
import apiService from '@/services/apiService';
import { useProfileSetting } from '@/composables/useProfileSetting';
import { reportBackendRefusal } from '@/utils/backendErrors';
import toggleButton from '@/components/helpers/toggleButton.vue';

const store = apiStore();
const { value: isEnabled, save } = useProfileSetting('FocuserSettings-UseFilterWheelOffsets', {
  fallback: false,
});

const filters = computed(() => store.profileInfo?.FilterWheelSettings?.FilterWheelFilters ?? []);
// The choice on its way to N.I.N.A.; otherwise the profile says which one it is
const wantedIndex = ref(null);
const shownIndex = computed(
  () => wantedIndex.value ?? filters.value.findIndex((filter) => filter.AutoFocusFilter)
);

// N.I.N.A. marks the filter itself, and takes the first one that is marked
async function updateAutoFocusFilter(newIndex) {
  wantedIndex.value = newIndex;
  try {
    for (let i = 0; i < filters.value.length; i++) {
      const response = await apiService.profileChangeValue(
        `FilterWheelSettings-FilterWheelFilters-${i}-AutoFocusFilter`,
        i === newIndex
      );
      if (reportBackendRefusal(response, 'components.backendErrors.deviceSetting')) break;
    }
    await store.fetchProfilInfos();
  } finally {
    wantedIndex.value = null;
  }
}
</script>
