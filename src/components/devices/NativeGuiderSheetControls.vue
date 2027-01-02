<template>
  <NativeGuiderControls v-if="guider.isAvailable" inline />
  <p v-else-if="guider.lastStatusAt || guider.statusError" class="text-sm text-status-warn">
    {{ guider.summary.reason || $t('components.guider.native.notConnectedHint') }}
  </p>
  <Spinner v-else class="mx-auto text-accent" />
</template>

<script setup>
import { ref } from 'vue';
import NativeGuiderControls from '@/components/guider/native/NativeGuiderControls.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useNativeGuiderStore } from '@/store/nativeGuiderStore';
import { useBackgroundAwarePolling } from '@/utils/appLifecycle';

const guider = useNativeGuiderStore();
// The feed alone does not tell whether the guider is calibrated
useBackgroundAwarePolling(() => guider.refreshStatus(), 2000, ref(true), { immediate: true });
</script>
