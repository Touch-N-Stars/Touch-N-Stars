<template>
  <RotatorStatus :move="move" />
  <RotatorMove :move="move" />
</template>

<script setup>
import RotatorMove from '@/components/rotator/RotatorMove.vue';
import RotatorStatus from '@/components/rotator/RotatorStatus.vue';
import { useRotatorMove } from '@/composables/useRotatorMove';

const move = useRotatorMove();
</script>
