<template>
  <!-- The last autofocus with its curve and all values -->
  <div v-if="run" class="flex flex-col gap-3">
    <HfAfChart :run="run" />
    <HfAfDetails :run="run" />
  </div>
  <p v-else-if="loaded" class="py-8 text-center text-sm text-content-muted">
    {{ $t('components.focuser.last.none') }}
  </p>
</template>

<script setup>
import HfAfChart from '@/components/focuser/HfAfChart.vue';
import HfAfDetails from '@/components/focuser/HfAfDetails.vue';
import { useLastAutofocusRun } from '@/composables/useLastAutofocusRun';

const { run, loaded } = useLastAutofocusRun();
</script>
