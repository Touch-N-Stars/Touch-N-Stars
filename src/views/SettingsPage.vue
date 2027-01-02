<template>
  <div class="min-h-screen">
    <h1 class="mb-2 text-center text-xl font-bold short:hidden">
      {{ $t('components.settings.title') }}
    </h1>
    <SettingsComp :tab="tab" :block="block" :twoPanes="orientation.width >= TWO_PANES_WIDTH" />
  </div>
</template>

<script setup>
import SettingsComp from '@/components/SettingsComp.vue';
import { useOrientation } from '@/composables/useOrientation';

defineProps({
  /** Area to open (/settings?tab=plateSolver). */
  tab: { type: String, default: null },
  /** Block of the overview to start at (/pins). */
  block: { type: String, default: null },
});

const TWO_PANES_WIDTH = 1024;
const { orientation } = useOrientation();
</script>
