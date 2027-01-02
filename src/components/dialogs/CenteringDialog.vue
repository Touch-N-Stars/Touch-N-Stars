<template>
  <CenteringRun v-bind="run">
    <!-- As long as the mount moves, whatever the run says: the first stop may not get through -->
    <SlewStopBar
      v-if="slewStop.visible.value"
      class="-m-1.5"
      :stopsSequence="slewStop.stopsSequence.value"
      :stopping="slewStop.stopping.value"
      @stop="stop"
    />
    <template v-else-if="run.phase === 'running'">
      <!-- The sequence holds the token of its own centering, the app cannot cancel that one -->
      <p v-if="sequenceStore.sequenceRunning" class="text-sm text-content-muted">
        {{ t('components.slewAndCenter.run.bySequence') }}
      </p>
      <button
        v-else
        type="button"
        class="tns-btn-secondary min-h-touch"
        :disabled="busy"
        @click="cancel"
      >
        {{ t('components.slewAndCenter.run.cancel') }}
      </button>
    </template>
    <button
      v-if="run.phase !== 'running'"
      type="button"
      class="tns-btn-secondary min-h-touch"
      @click="$emit('close')"
    >
      {{ t('common.close') }}
    </button>
  </CenteringRun>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import CenteringRun from '@/components/mount/CenteringRun.vue';
import SlewStopBar from '@/components/mount/SlewStopBar.vue';
import { useSlewStop } from '@/composables/useSlewStop';
import { useDialogStore } from '@/store/dialogStore';
import { useSequenceStore } from '@/store/sequenceStore';

defineProps({
  // The values of useCenteringRun()
  run: { type: Object, required: true },
});
defineEmits(['close']);

const { t } = useI18n();
const dialogStore = useDialogStore();
const sequenceStore = useSequenceStore();
const slewStop = useSlewStop();
const busy = ref(false);

// N.I.N.A. takes several seconds to close its window after the stop
async function stop() {
  const seen = dialogStore.shownPlateSolvingDialog();
  if (await slewStop.stop()) await dialogStore.dismissPlateSolvingDialog(seen);
}

async function cancel() {
  busy.value = true;
  await dialogStore.closePlateSolvingDialog();
  busy.value = false;
}
</script>
