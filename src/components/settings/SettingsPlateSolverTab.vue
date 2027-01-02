<template>
  <div class="space-y-6">
    <PlateSolverSettingsPanel v-if="store.profileInfo?.PlateSolveSettings" />
  </div>
</template>

<script setup>
import { apiStore } from '@/store/store';
import PlateSolverSettingsPanel from '@/components/settings/plateSolver/PlateSolverSettingsPanel.vue';

const store = apiStore();
</script>
