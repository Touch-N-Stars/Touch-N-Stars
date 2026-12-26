<template>
  <div class="tns-card flex flex-col gap-3">
    <SettingRow :label="$t('updates.installedVersion')">
      <span class="text-sm text-content-muted break-all">{{ version }}</span>
    </SettingRow>
    <template v-if="isNativePlatform()">
      <CheckForUpdateButton />
      <SetBeta />
      <SetDevChannel v-if="settingsStore.devChannelUnlocked" />
    </template>
    <!-- The browser gets the app from the plugin, there is nothing to install here -->
    <p v-else class="text-sm text-content-muted">{{ $t('updates.browserHint') }}</p>
  </div>
</template>

<script setup>
import version from '@/version';
import { isNativePlatform } from '@/services/updateService';
import { useSettingsStore } from '@/store/settingsStore';
import SettingRow from '@/components/helpers/SettingRow.vue';
import CheckForUpdateButton from '@/components/settings/general/CheckForUpdateButton.vue';
import SetBeta from '@/components/settings/general/SetBeta.vue';
import SetDevChannel from '@/components/settings/general/SetDevChannel.vue';

const settingsStore = useSettingsStore();
</script>
