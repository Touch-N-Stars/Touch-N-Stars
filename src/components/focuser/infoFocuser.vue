<template>
  <!-- What the focuser reports beyond position, temperature and movement (PINS only) -->
  <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
    <StatusBool
      v-if="focuserStore.focuserSettings.IsStalled !== undefined"
      compact
      :isEnabled="focuserStore.focuserSettings.IsStalled"
      :enabledText="$t('components.focuser.IsStalled')"
      :disabledText="$t('components.focuser.IsStalled')"
      :state="focuserStore.focuserSettings.IsStalled ? 'danger' : 'idle'"
    />
    <StatusString
      v-if="focuserStore.focuserSettings.HeatingPower !== undefined"
      compact
      secondary
      :Name="$t('components.focuser.HeatingPower')"
      :Value="focuserStore.focuserSettings.HeatingPower + ' %'"
    />
    <StatusString
      v-if="focuserStore.focuserSettings.BoardTemperature !== undefined"
      compact
      secondary
      :Name="$t('components.focuser.BoardTemperature')"
      :Value="focuserStore.focuserSettings.BoardTemperature?.toFixed(1) + ' °C'"
    />
    <StatusBool
      v-if="focuserStore.focuserSettings.DcPower !== undefined"
      compact
      :isEnabled="focuserStore.focuserSettings.DcPower"
      :enabledText="$t('components.focuser.DcPower')"
      :disabledText="$t('components.focuser.DcPower')"
    />
    <StatusString
      v-if="
        focuserStore.focuserSettings.StepSize !== undefined &&
        focuserStore.focuserSettings.StepSize !== -1 &&
        !isNaN(focuserStore.focuserSettings.StepSize)
      "
      compact
      secondary
      :isEnabled="true"
      :Name="$t('components.focuser.StepSize')"
      :Value="focuserStore.focuserSettings.StepSize.toFixed(4) + ' µm'"
    />
    <StatusString
      v-if="
        focuserStore.focuserSettings.MaxStep !== undefined &&
        focuserStore.focuserSettings.MaxStep !== -1 &&
        !isNaN(focuserStore.focuserSettings.MaxStep)
      "
      compact
      secondary
      :isEnabled="true"
      :Name="$t('components.focuser.settings.MaxStep')"
      :Value="focuserStore.focuserSettings.MaxStep"
    />
  </div>
</template>

<script setup>
import StatusBool from '@/components/helpers/StatusBool.vue';
import StatusString from '@/components/helpers/StatusString.vue';
import { useFocuserStore } from '@/store/focuserStore';

const focuserStore = useFocuserStore();
</script>
