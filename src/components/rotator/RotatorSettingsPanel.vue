<template>
  <section class="tns-card flex flex-col gap-2">
    <h2 class="tns-section-title">{{ $t('components.rotator.settings.title') }}</h2>
    <div class="flex flex-col divide-y divide-line">
      <SettingRow
        v-if="store.rotatorInfo.CanReverse !== false"
        :label="$t('components.rotator.reverse')"
      >
        <toggleButton
          :label="$t('components.rotator.reverse')"
          :status-value="toggles.shown('reverse', store.rotatorInfo.Reverse)"
          :pending="toggles.isPending('reverse')"
          data-testid="rotator-reverse"
          @update:status-value="toggleReverse"
        />
      </SettingRow>
      <SettingRow :label="$t('components.rotator.settings.RangeType')">
        <select
          v-model="rangeType"
          class="tns-select w-auto!"
          :class="rangeGlow"
          :aria-label="$t('components.rotator.settings.RangeType')"
          @change="saveRange"
        >
          <option v-for="size in RANGES" :key="size" :value="size">
            {{ $t(`components.rotator.settings.${size}`) }}
          </option>
        </select>
      </SettingRow>
      <!-- Without a limit there is nothing that starts anywhere -->
      <div v-if="rangeType !== 'FULL'" class="flex min-h-touch items-center py-1">
        <SettingInput
          class="w-full"
          labelKey="components.rotator.settings.RangeStartMechanicalPosition"
          settingKey="RotatorSettings-RangeStartMechanicalPosition"
          :modelValue="store.profileInfo?.RotatorSettings?.RangeStartMechanicalPosition ?? 0"
          :min="0"
          :max="360"
          :step="1"
        />
      </div>
    </div>
    <WandererRotatorSettings v-if="isWanderer" />
  </section>
</template>

<script setup>
import { computed } from 'vue';
import SettingRow from '@/components/helpers/SettingRow.vue';
import SettingInput from '@/components/helpers/settings/UpdateProfileNumber.vue';
import toggleButton from '@/components/helpers/toggleButton.vue';
import WandererRotatorSettings from '@/components/rotator/WandererRotatorSettings.vue';
import { useDeviceToggles } from '@/composables/useDeviceToggles';
import { useProfileSetting } from '@/composables/useProfileSetting';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';

const RANGES = ['FULL', 'HALF', 'QUARTER'];

const store = apiStore();
const toggles = useDeviceToggles('rotator', 'components.backendErrors.switchSet');
const {
  value: rangeType,
  save: saveRange,
  glowClass: rangeGlow,
} = useProfileSetting('RotatorSettings-RangeType', { fallback: 'FULL' });

const isWanderer = computed(() => store.rotatorInfo.Name?.includes('Wanderer') ?? false);

function toggleReverse() {
  return toggles.toggle(
    'reverse',
    () => store.rotatorInfo.Reverse,
    (on) => apiService.rotatorAction(`reverse?reverseDirection=${on}`)
  );
}
</script>
