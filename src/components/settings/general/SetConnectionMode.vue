<template>
  <div class="flex flex-col gap-1">
    <label for="connection-mode" class="tns-label">
      {{ $t('components.settings.connectionMode.title') }}
    </label>
    <select id="connection-mode" v-model="mode" class="tns-select w-full">
      <option v-for="option in CONNECTION_MODES" :key="option" :value="option">
        {{ $t(`components.settings.connectionMode.${option}.title`) }}
      </option>
    </select>
    <p class="text-xs text-content-faint">
      {{ $t(`components.settings.connectionMode.${mode}.description`) }}
    </p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { CONNECTION_MODES, connectionMode, settingFor } from '@/services/rig/connectionMode';
import { useSettingsStore } from '@/store/settingsStore';

const settingsStore = useSettingsStore();

// Nothing else to do on a change: the next pass of the polling connects the new way.
const mode = computed({
  get: () => connectionMode(settingsStore.rigConnectionMode),
  set: (chosen) => {
    settingsStore.rigConnectionMode = settingFor(chosen);
    console.log(`[Rig] connection mode set to ${chosen}`);
  },
});
</script>
