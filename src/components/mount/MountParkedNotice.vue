<template>
  <!-- Explains why the tracking buttons are greyed out. The Unpark button above it stands out
       while the mount is parked (controlMount.vue). -->
  <div
    v-if="store.mountIsParked"
    class="flex items-start gap-2 rounded-control border border-status-warn/40 bg-status-warn/10 p-3"
  >
    <span class="tns-dot bg-status-warn mt-1.5 shrink-0"></span>
    <p class="text-sm text-content">{{ $t('components.mount.control.parkedNotice') }}</p>
  </div>
</template>

<script setup>
import { apiStore } from '@/store/store';

const store = apiStore();
</script>
