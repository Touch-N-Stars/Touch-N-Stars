<template>
  <button
    v-if="store.mountInfo.CanFindHome"
    @click="run"
    :class="['tns-btn-secondary', statusClass]"
  >
    {{ $t('components.mount.control.home') }}
  </button>
</template>

<script setup>
import { apiStore } from '@/store/store';
import { useMountAction } from '@/composables/useMountAction';

const store = apiStore();
const { run, statusClass } = useMountAction('home', {
  // Drives the mount away from the target, like parking.
  errorKey: 'components.backendErrors.mountHome',
  confirm: {
    title: 'components.mount.control.confirmHomeTitle',
    message: 'components.mount.control.confirmHomeMessage',
    button: 'components.mount.control.home',
  },
});
</script>
