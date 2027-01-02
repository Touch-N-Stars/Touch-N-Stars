<template>
  <div class="flex flex-col gap-4">
    <!-- Navigation with four areas; the simple mode has its own -->
    <div v-if="!simpleModeActive" class="tns-card py-1!">
      <SettingRow
        :label="$t('components.settings.areaNavigation.title')"
        :description="$t('components.settings.areaNavigation.description')"
      >
        <ToggleButton
          :label="$t('components.settings.areaNavigation.title')"
          :statusValue="settingsStore.areaNavigation"
          data-testid="area-navigation"
          @update:statusValue="settingsStore.areaNavigation = $event"
        />
      </SettingRow>
    </div>

    <!-- The four areas have nothing to sort -->
    <NavbarCustomizationSettings v-if="simpleModeActive || !settingsStore.areaNavigation" />

    <StatusBarCustomizationSettings />
  </div>
</template>

<script setup>
import { useSimpleMode } from '@/composables/useSimpleMode';
import { useSettingsStore } from '@/store/settingsStore';
import SettingRow from '@/components/helpers/SettingRow.vue';
import ToggleButton from '@/components/helpers/toggleButton.vue';
import NavbarCustomizationSettings from '@/components/settings/general/NavbarCustomizationSettings.vue';
import StatusBarCustomizationSettings from '@/components/settings/general/StatusBarCustomizationSettings.vue';

const settingsStore = useSettingsStore();
const { active: simpleModeActive } = useSimpleMode();
</script>
