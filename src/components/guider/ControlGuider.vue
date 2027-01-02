<template>
  <GuiderActionBar
    :main="actions.main"
    :more="actions.more"
    :pending="pending"
    :inline="inline"
    @run="run"
  />
</template>

<script setup>
import GuiderActionBar from '@/components/guider/GuiderActionBar.vue';
import { useGuiderCommands } from '@/composables/useGuiderCommands';

defineProps({ inline: { type: Boolean, default: false } });

const { actions, pending, run } = useGuiderCommands({ pageActions: false });
</script>
