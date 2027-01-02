<template>
  <!-- What only the rotators of Wanderer offer -->
  <div class="flex flex-col divide-y divide-line border-t border-line">
    <DeviceValueSetting
      labelKey="components.rotator.settings.Backlash"
      inputId="rotator-backlash"
      :max="360"
      :step="0.1"
      :read="apiService.getRotatorBacklash"
      :write="apiService.setRotatorBacklash"
    />
    <SettingRow :label="$t('components.rotator.settings.Overshoot')">
      <toggleButton
        :label="$t('components.rotator.settings.Overshoot')"
        :status-value="overshoot"
        @update:status-value="saveOvershoot"
      />
    </SettingRow>
    <template v-if="overshoot">
      <SettingRow :label="$t('components.rotator.settings.OvershootDirection')">
        <toggleButton
          :label="$t('components.rotator.settings.OvershootDirection')"
          :status-value="direction"
          @update:status-value="saveDirection"
        />
      </SettingRow>
      <div class="flex min-h-touch items-center py-1">
        <SettingInput
          class="w-full"
          labelKey="components.rotator.settings.OvershootAngle"
          settingKey="RotatorSettings-OvershootAngle"
          :modelValue="store.profileInfo?.RotatorSettings?.OvershootAngle ?? 0"
          :min="0"
          :max="360"
          :step="0.1"
        />
      </div>
    </template>
    <div class="pt-3">
      <button type="button" class="tns-btn-danger" @click="resetZero">
        {{ $t('components.rotator.settings.ResetPosition') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n';
import DeviceValueSetting from '@/components/helpers/settings/DeviceValueSetting.vue';
import SettingRow from '@/components/helpers/SettingRow.vue';
import SettingInput from '@/components/helpers/settings/UpdateProfileNumber.vue';
import toggleButton from '@/components/helpers/toggleButton.vue';
import { useProfileSetting } from '@/composables/useProfileSetting';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { reportBackendRefusal } from '@/utils/backendErrors';

const { t } = useI18n();
const store = apiStore();
const toastStore = useToastStore();

// N.I.N.A. stores these as booleans but takes them as 'true' / 'false' strings
const { value: overshoot, save: saveOvershoot } = useProfileSetting('RotatorSettings-Overshoot', {
  fallback: false,
  toProfile: String,
});
const { value: direction, save: saveDirection } = useProfileSetting(
  'RotatorSettings-OvershootDirection',
  { fallback: false, toProfile: String }
);

async function resetZero() {
  const label = t('components.rotator.settings.ResetPosition');
  const confirmed = await toastStore.showConfirmation(
    label,
    t('components.rotator.settings.confirmReset'),
    label,
    t('common.cancel')
  );
  if (!confirmed) return;
  const response = await apiService.rotatorAction('reset-position');
  if (reportBackendRefusal(response, 'components.backendErrors.deviceSetting')) return;
  await store.refreshDeviceInfo('rotator');
}
</script>
