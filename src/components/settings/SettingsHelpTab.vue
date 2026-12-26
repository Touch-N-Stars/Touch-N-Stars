<template>
  <div class="flex flex-col gap-4">
    <!-- Backup / restore of the device-local settings -->
    <BackupRestoreSettings />

    <div class="tns-card flex flex-col gap-3">
      <h3 class="tns-section-title">{{ $t('components.settings.areas.guides') }}</h3>
      <button type="button" class="tns-btn-secondary" @click="showTutorial">
        {{ $t('components.settings.showTutorial') }}
      </button>
      <!-- resetSetupWizard() bumps openRequest, which is what App.vue watches to reopen the
           overlay - clearing `completed` alone would not re-fire after a cancel. -->
      <button type="button" class="tns-btn-secondary" @click="settingsStore.resetSetupWizard()">
        {{ $t('components.setupWizard.restart') }}
      </button>
    </div>

    <div class="tns-card flex flex-col gap-3">
      <h3 class="tns-section-title">{{ $t('components.settings.debug.title') }}</h3>
      <SetDebug />
      <div v-if="store.isPINS" class="flex items-center justify-between gap-3">
        <p class="text-sm text-content">{{ $t('components.settings.debug.logLevel') }}</p>
        <SetLogLevel />
      </div>
    </div>

    <TutorialModal
      v-if="tutorialOpen"
      :steps="settingsStore.tutorial.steps"
      @close="closeTutorial"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import TutorialModal from '@/components/TutorialModal.vue';
import SetDebug from '@/components/settings/general/SetDebug.vue';
import SetLogLevel from '@/components/settings/general/SetLogLevel.vue';
import BackupRestoreSettings from '@/components/settings/general/BackupRestoreSettings.vue';

const store = apiStore();
const settingsStore = useSettingsStore();

const tutorialOpen = ref(false);

function showTutorial() {
  tutorialOpen.value = true;
  settingsStore.resetTutorial();
}

function closeTutorial() {
  tutorialOpen.value = false;
  settingsStore.completeTutorial();
}
</script>
