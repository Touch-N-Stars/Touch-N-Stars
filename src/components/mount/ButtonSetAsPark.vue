<template>
  <button
    v-if="store.mountInfo.CanSetPark"
    @click="run"
    :class="['tns-btn-secondary', statusClass]"
  >
    {{ $t('components.mount.control.set_as_park') }}
  </button>
</template>

<script setup>
import { apiStore } from '@/store/store';
import { useMountAction } from '@/composables/useMountAction';

const store = apiStore();
const { run, statusClass } = useMountAction('set-park-position', {
  // Overwrites the stored park position, which cannot be undone.
  errorKey: 'components.backendErrors.mountSetPark',
  confirm: {
    title: 'components.mount.control.confirmSetParkTitle',
    message: 'components.mount.control.confirmSetParkMessage',
    button: 'components.mount.control.set_as_park',
  },
});
</script>
