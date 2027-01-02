<template>
  <button
    v-if="store.mountInfo.CanPark"
    @click="run"
    data-haptic="medium"
    :class="['tns-btn-secondary', statusClass]"
  >
    {{ $t('components.mount.control.park') }}
  </button>
</template>

<script setup>
import { apiStore } from '@/store/store';
import { useMountAction } from '@/composables/useMountAction';

const store = apiStore();
const { run, statusClass } = useMountAction('park', {
  // Parking stops tracking and drives the mount away from the target, so it must
  // not be triggerable by a single stray tap in the dark.
  errorKey: 'components.backendErrors.mountPark',
  confirm: {
    title: 'components.mount.control.confirmParkTitle',
    message: 'components.mount.control.confirmParkMessage',
    button: 'components.mount.control.park',
  },
});
</script>
