<template>
  <!-- The window shares a phone screen with the values below the chart -->
  <AutofocusRun
    v-slot="{ running }"
    class="[--af-chart-height:12rem]"
    @phase="$emit('phase', $event)"
  >
    <template v-if="running">
      <!-- The plan holds the token of its own autofocus, the app cannot cancel that one -->
      <p v-if="sequenceStore.sequenceRunning" class="text-sm text-content-muted">
        {{ t('components.focuser.run.bySequence') }}
      </p>
      <button v-else class="tns-btn-secondary min-h-touch" :disabled="busy" @click="cancel">
        {{ t('components.focuser.cancel_autofocus') }}
      </button>
    </template>
    <button v-else class="tns-btn-secondary min-h-touch" @click="$emit('close')">
      {{ t('common.close') }}
    </button>
  </AutofocusRun>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AutofocusRun from '@/components/focuser/AutofocusRun.vue';
import { useDialogStore } from '@/store/dialogStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { apiStore } from '@/store/store';

// phase: 'running' | 'done' | 'failed'
defineEmits(['close', 'phase']);

const { t } = useI18n();
const dialogStore = useDialogStore();
const sequenceStore = useSequenceStore();
const store = apiStore();
const busy = ref(false);

async function cancel() {
  busy.value = true;
  store.afCancelled = true;
  await dialogStore.closeAutoFocusDialog();
  busy.value = false;
}
</script>
