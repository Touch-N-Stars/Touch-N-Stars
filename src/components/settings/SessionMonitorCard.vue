<template>
  <!-- With PINS on screen the full card under PINS, System has this -->
  <section
    v-if="!store.isPINS && sessionNotificationState.monitor?.enabled"
    class="tns-card flex flex-col gap-2 sm:gap-3"
  >
    <h3 class="tns-section-title">
      {{ $t('components.settings.sessionNotifications.title') }}
    </h3>
    <SessionMonitorStatus />
  </section>
</template>

<script setup>
import { onMounted } from 'vue';
import { apiStore } from '@/store/store';
import {
  refreshMonitorStatus,
  sessionNotificationState,
} from '@/services/sessionNotificationService';
import SessionMonitorStatus from './SessionMonitorStatus.vue';

const store = apiStore();

onMounted(() => void refreshMonitorStatus());
</script>
