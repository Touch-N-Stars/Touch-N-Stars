<template>
  <div class="flex flex-col gap-4">
    <SetInstance />
    <div v-if="Capacitor.getPlatform() === 'android'" class="tns-card py-1!">
      <SettingRow
        :label="$t('components.settings.wifiBinding.title')"
        :description="$t('components.settings.wifiBinding.description')"
      >
        <ToggleButton
          :label="$t('components.settings.wifiBinding.title')"
          :statusValue="settingsStore.wifiBindingEnabled"
          @update:statusValue="settingsStore.setWifiBindingEnabled($event)"
        />
      </SettingRow>
    </div>
  </div>
</template>

<script setup>
import { Capacitor } from '@capacitor/core';
import { useSettingsStore } from '@/store/settingsStore';
import SettingRow from '@/components/helpers/SettingRow.vue';
import ToggleButton from '@/components/helpers/toggleButton.vue';
import SetInstance from '@/components/settings/general/SetInstance.vue';

const settingsStore = useSettingsStore();
</script>
