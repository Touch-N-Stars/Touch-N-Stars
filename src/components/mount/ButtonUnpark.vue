<template>
  <button
    v-if="store.mountInfo.CanPark"
    @click="run"
    :class="[lead ? 'tns-btn-primary' : 'tns-btn-secondary', statusClass]"
  >
    {{ $t('components.mount.control.unpark') }}
  </button>
</template>

<script setup>
import { apiStore } from '@/store/store';
import { useMountAction } from '@/composables/useMountAction';

defineProps({
  // Nothing else works before it, so it stands out
  lead: { type: Boolean, default: false },
});

const store = apiStore();
const { run, statusClass } = useMountAction('unpark', {
  errorKey: 'components.backendErrors.mountUnpark',
});
</script>
