<template>
  <div class="tns-card flex flex-col divide-y divide-line py-1!">
    <SettingRow :label="$t('components.settings.language')">
      <select
        v-model="currentLanguage"
        class="tns-select"
        :aria-label="$t('components.settings.language')"
        @change="changeLanguage($event.target.value)"
      >
        <option v-for="lang in languages" :key="lang.code" :value="lang.code">
          {{ lang.name }}
        </option>
      </select>
    </SettingRow>
    <SettingRow v-if="!simpleModeActive" :label="$t('components.settings.startPage.title')">
      <!-- The simple mode opens its own -->
      <select
        v-model="settingsStore.startPage"
        class="tns-select"
        :aria-label="$t('components.settings.startPage.title')"
      >
        <option value="overview">{{ $t('nav.overview') }}</option>
        <option value="equipment">{{ $t('components.settings.startPage.equipment') }}</option>
      </select>
    </SettingRow>
    <SettingRow
      v-if="store.isPINS"
      :label="$t('components.simpleMode.settings.title')"
      :description="`${$t('components.simpleMode.settings.description')}\n${$t('components.simpleMode.settings.navbarHint')}`"
    >
      <ToggleButton
        :label="$t('components.simpleMode.settings.title')"
        :statusValue="settingsStore.simpleMode?.enabled === true"
        @update:statusValue="onToggleSimpleMode"
      />
    </SettingRow>
    <SettingRow
      :label="$t('components.settings.redLight.title')"
      :description="`${$t('components.settings.redLight.description')}\n${$t('components.settings.redLight.limits')}`"
    >
      <ToggleButton
        :label="$t('components.settings.redLight.title')"
        :statusValue="redLight"
        @update:statusValue="redLight = $event"
      />
    </SettingRow>
    <SettingRow
      v-if="keepAwakeSupported"
      :label="$t('components.settings.keepAwake.title')"
      :description="`${$t('components.settings.keepAwake.description')}\n${$t('components.settings.keepAwake.auto')}`"
    >
      <ToggleButton
        :label="$t('components.settings.keepAwake.title')"
        :statusValue="settingsStore.keepAwakeEnabled"
        @update:statusValue="settingsStore.setKeepAwakeEnabled"
      />
    </SettingRow>
    <SettingRow
      :label="$t('components.settings.input.title')"
      :description="$t('components.settings.input.touchOptimized')"
    >
      <ToggleButton
        :label="$t('components.settings.input.title')"
        :statusValue="settingsStore.touchOptimized"
        @update:statusValue="settingsStore.touchOptimized = $event"
      />
    </SettingRow>
    <SettingRow
      v-if="['android', 'ios'].includes(Capacitor.getPlatform())"
      :label="$t('components.settings.haptics.title')"
      :description="$t('components.settings.haptics.description')"
    >
      <ToggleButton
        :label="$t('components.settings.haptics.title')"
        :statusValue="settingsStore.hapticsEnabled"
        @update:statusValue="settingsStore.hapticsEnabled = $event"
      />
    </SettingRow>
  </div>
</template>

<script setup>
import { ref, onMounted, watchEffect } from 'vue';
import { useI18n } from 'vue-i18n';
import { getAvailableLanguages, getBackendLanguageCode, setLocaleLanguage } from '@/i18n';
import apiService from '@/services/apiService';
import { useRedLight } from '@/composables/useRedLight';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { Capacitor } from '@capacitor/core';
import { useRouter } from 'vue-router';
import { isKeepAwakeSupported } from '@/composables/useKeepAwake';
import ToggleButton from '@/components/helpers/toggleButton.vue';
import SettingRow from '@/components/helpers/SettingRow.vue';

const { locale } = useI18n();
const settingsStore = useSettingsStore();
const store = apiStore();
const router = useRouter();
const { active: simpleModeActive } = useSimpleMode();
const { redLight } = useRedLight();

// Switching the simple mode on lands on its home page, so the change is visible at once.
function onToggleSimpleMode(enabled) {
  settingsStore.setSimpleModeEnabled(enabled);
  if (enabled) router.push('/start');
}

const currentLanguage = ref(settingsStore.getLanguage());
const languages = getAvailableLanguages();
const keepAwakeSupported = ref(false);

onMounted(async () => {
  keepAwakeSupported.value = await isKeepAwakeSupported();
});

watchEffect(() => {
  currentLanguage.value = locale.value;
});

// Watch language changes
const changeLanguage = async (newLanguage) => {
  const activeLanguage = await setLocaleLanguage(newLanguage);

  if (store.isPINS || store.checkVersionNewerOrEqual(store.currentTnsPluginVersion, '1.2.8.0')) {
    const backendCode = getBackendLanguageCode(activeLanguage);
    if (backendCode && store.isBackendReachable) {
      await apiService.setLanguage(backendCode);
    }
  }
};
</script>
