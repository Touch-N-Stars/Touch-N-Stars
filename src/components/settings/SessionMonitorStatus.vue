<template>
  <!-- Whatever rig is on screen: a running background monitor can always be seen and stopped -->
  <div v-if="monitor?.enabled" class="flex flex-col sm:flex-row sm:items-center gap-2">
    <p
      role="status"
      class="text-sm flex items-center gap-2 grow min-w-0"
      :class="monitor.connected ? 'text-status-success' : 'text-content-muted'"
    >
      <span
        class="tns-dot"
        :class="monitor.connected ? 'bg-status-ok' : 'bg-status-warn'"
        aria-hidden="true"
      ></span>
      <span class="break-words min-w-0">
        {{ t(monitor.connected ? `${k}.watchingRig` : `${k}.connectingRig`, { rig }) }}
      </span>
    </p>
    <button class="tns-btn-secondary sm:w-auto!" :disabled="stopping" @click="stop">
      {{ t(`${k}.native.stop`) }}
    </button>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useBackgroundAwarePolling } from '@/utils/appLifecycle';
import {
  isBackgroundMonitorSupported,
  refreshMonitorStatus,
  sessionNotificationState,
  setBackgroundMonitor,
} from '@/services/sessionNotificationService';

const k = 'components.settings.sessionNotifications';
const REFRESH_MS = 5000;
const { t } = useI18n();
const monitor = computed(() => sessionNotificationState.monitor);
const rig = computed(() => monitor.value?.rigName || 'PINS');
const stopping = ref(false);

async function stop() {
  stopping.value = true;
  try {
    await setBackgroundMonitor(false);
  } finally {
    stopping.value = false;
  }
}

useBackgroundAwarePolling(refreshMonitorStatus, REFRESH_MS, ref(isBackgroundMonitorSupported()), {
  immediateOnResume: true,
});
</script>
