<template>
  <div class="tns-card flex flex-col gap-3">
    <div>
      <h3 class="tns-section-title">{{ $t('components.settings.areas.appUpdate') }}</h3>
      <p class="text-sm text-content-muted">
        {{ $t(isNativePlatform() ? 'updates.appHint' : 'updates.browserHint') }}
      </p>
    </div>
    <SettingRow :label="$t('updates.installedVersion')">
      <span class="text-sm text-content-muted break-all">{{ version }}</span>
    </SettingRow>
    <template v-if="isNativePlatform()">
      <p v-if="state" class="flex items-center gap-2 text-sm text-content" role="status">
        <span class="tns-dot" :class="state.dot"></span>
        {{ state.text }}
      </p>
      <CheckForUpdateButton />
      <SetBeta />
      <SetDevChannel v-if="settingsStore.devChannelUnlocked" />
    </template>
    <SetConnectionMode v-if="settingsStore.devChannelUnlocked" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import version from '@/version';
import { appUpdateState, isNativePlatform } from '@/services/updateService';
import { useSettingsStore } from '@/store/settingsStore';
import SettingRow from '@/components/helpers/SettingRow.vue';
import CheckForUpdateButton from '@/components/settings/general/CheckForUpdateButton.vue';
import SetBeta from '@/components/settings/general/SetBeta.vue';
import SetConnectionMode from '@/components/settings/general/SetConnectionMode.vue';
import SetDevChannel from '@/components/settings/general/SetDevChannel.vue';

const { t } = useI18n();
const settingsStore = useSettingsStore();

const state = computed(() => {
  switch (appUpdateState.value?.status) {
    case 'available':
      return {
        dot: 'bg-accent',
        text: t('updates.versionAvailable', { version: appUpdateState.value.version }),
      };
    case 'current':
      return { dot: 'bg-status-ok', text: t('updates.upToDate') };
    case 'failed':
      return { dot: 'bg-status-warn', text: t('updates.checkFailedTitle') };
    default:
      return null;
  }
});
</script>
