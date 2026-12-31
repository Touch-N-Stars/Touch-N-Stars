<template>
  <div v-if="setup" class="flex flex-col gap-2" data-testid="indi-setup-check">
    <div
      v-if="problem"
      class="flex flex-col gap-2 rounded-control border border-status-warn/40 bg-status-warn/10 p-3 text-sm text-content"
      data-testid="indi-setup-problem"
    >
      <p class="break-words">{{ problem }}</p>
      <code
        v-if="installCommand"
        class="select-all break-all rounded-control bg-surface-2 px-2 py-1 text-xs"
        >{{ installCommand }}</code
      >
      <details v-if="logLines.length">
        <summary class="cursor-pointer text-xs text-content-muted">
          {{ t('components.indiSetup.check.log') }}
        </summary>
        <pre class="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs">{{
          logLines.join('\n')
        }}</pre>
      </details>
    </div>
    <p
      v-if="rescanFailed"
      class="text-sm text-status-danger break-words"
      data-testid="indi-rescan-failed"
    >
      {{ t('components.indiSetup.check.rescanFailed') }}
    </p>
    <p v-if="starting" class="text-xs text-content-muted break-words">
      {{ t('components.indiSetup.check.starting') }}
    </p>
    <p v-if="withoutDevice" class="text-xs text-content-muted break-words">{{ withoutDevice }}</p>
    <button
      type="button"
      class="tns-btn-ghost justify-start! px-0! text-sm!"
      data-testid="indi-rescan"
      :disabled="busy"
      @click="rescan"
    >
      <Spinner v-if="busy" size="sm" />
      <ArrowPathIcon v-else class="h-4 w-4" />
      {{ t('components.indiSetup.check.rescan') }}
    </button>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import apiPinsService from '@/services/apiPinsService';
import { useIndiSetupCheck } from '@/composables/useIndiSetupCheck';
import { indiSetupProblem } from '@/utils/indiSetup';

/**
 * Says what keeps INDI from working on this PINS, and searches for installed drivers again.
 * Renders nothing on a plugin that cannot check it.
 */
const emit = defineEmits(['rescanned']);

const { t } = useI18n();

const LOG_LINES = 15;

const {
  setup,
  busy,
  rescanFailed,
  load,
  rescan: searchAgain,
  dispose,
} = useIndiSetupCheck(apiPinsService);

const problemKind = computed(() => indiSetupProblem(setup.value));
const problem = computed(() =>
  problemKind.value
    ? t(`components.indiSetup.check.${problemKind.value}`, {
        server: setup.value.ForeignServer ?? '',
      })
    : ''
);
const installCommand = computed(() =>
  problemKind.value === 'notInstalled' ? setup.value.InstallCommand : ''
);
const logLines = computed(() =>
  problemKind.value === 'failed' ? (setup.value.ServerLog ?? []).slice(-LOG_LINES) : []
);
const starting = computed(() => !problem.value && setup.value?.ServerState === 'Starting');
const withoutDevice = computed(() => {
  const drivers = setup.value?.DriversWithoutDevice ?? [];
  if (problem.value || drivers.length === 0) return '';
  return t('components.indiSetup.check.withoutDevice', { drivers: drivers.join(', ') });
});

async function rescan() {
  if (busy.value) return;
  await searchAgain();
  emit('rescanned');
}

onMounted(load);
onBeforeUnmount(dispose);
</script>
