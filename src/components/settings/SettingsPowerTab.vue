<template>
  <div class="tns-card flex flex-col gap-3">
    <p class="text-sm text-content">{{ $t('components.settings.system.description') }}</p>
    <p class="text-sm text-content-muted">{{ $t('components.settings.system.info') }}</p>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="tns-btn-secondary" @click="powerAction = 'restart'">
        {{ $t('components.settings.system.restart') }}
      </button>
      <button type="button" class="tns-btn-danger" @click="powerAction = 'shutdown'">
        {{ $t('components.settings.system.shutdown') }}
      </button>
    </div>
    <!-- Asks first, then shows the progress -->
    <SystemPowerModal v-if="powerAction" :initialAction="powerAction" @close="powerAction = null" />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import SystemPowerModal from '@/components/system/SystemPowerModal.vue';

const powerAction = ref(null);
</script>
