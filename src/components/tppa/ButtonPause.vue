<template>
  <button type="button" class="tns-btn-secondary" @click="pauseResume">
    <component :is="tppaStore.isPause ? PlayIcon : PauseIcon" class="size-5 shrink-0" />
    <span>{{ $t(tppaStore.isPause ? 'components.tppa.resume' : 'components.tppa.pause') }}</span>
  </button>
</template>

<script setup>
import { tppa as websocketService } from '@/services/rig/rigConnections';
import { useTppaStore } from '@/store/tppaStore';
import { PauseIcon, PlayIcon } from '@heroicons/vue/24/outline';

const tppaStore = useTppaStore();

function pauseResume() {
  const Action = tppaStore.isPause ? 'resume-alignment' : 'pause-alignment';
  if (websocketService.sendMessage(JSON.stringify({ Action }))) {
    tppaStore.isPause = !tppaStore.isPause;
  }
}
</script>
