<template>
  <div class="tns-card flex flex-col gap-3">
    <div>
      <h3 class="tns-section-title">{{ $t('components.settings.areas.upgrade') }}</h3>
      <p class="text-sm text-content-muted">{{ $t('updates.pinsHint') }}</p>
    </div>

    <SettingRow v-if="store.currentPinsVersion" :label="$t('updates.installedVersion')">
      <span class="text-sm text-content-muted break-all">{{ store.currentPinsVersion }}</span>
    </SettingRow>

    <div class="flex items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2 text-sm" role="status">
        <Spinner v-if="isCheckingUpdates" size="sm" />
        <span v-else class="tns-dot" :class="state.dot"></span>
        <span class="text-content break-words">{{ state.text }}</span>
      </div>
      <button
        type="button"
        class="tns-btn-ghost shrink-0"
        :disabled="isCheckingUpdates || status === 'Running'"
        @click="checkUpdates()"
      >
        {{ $t('plugins.pins.checkUpdates') }}
      </button>
    </div>
    <template v-if="updatesCheckError">
      <FoldButton v-model="showCheckError" :label="$t('common.technicalDetails')" />
      <p v-if="showCheckError" class="select-text text-xs text-content-muted break-words">
        {{ updatesCheckError }}
      </p>
    </template>

    <template v-if="availableUpdatePackages.length">
      <FoldButton v-model="showPackages" :label="$t('plugins.pins.updatesModalTitle')" />
      <ul v-if="showPackages" class="flex flex-col gap-1" data-testid="pins-update-list">
        <li
          v-for="pkg in availableUpdatePackages"
          :key="pkg.name"
          class="flex flex-col rounded-control bg-surface-2 px-3 py-2"
        >
          <span class="text-sm text-content break-all">{{ pkg.name }}</span>
          <span class="text-xs text-content-muted font-mono break-all">
            {{ pkg.installedVersion || '–' }} → {{ pkg.latestVersion || '–' }}
          </span>
        </li>
      </ul>
    </template>

    <p v-if="sequenceStore.sequenceRunning" class="text-sm text-status-warn">
      {{ $t('components.ninaPluginInstall.sequenceWarning') }}
    </p>
    <button
      type="button"
      :class="availableUpdatePackages.length ? 'tns-btn-primary' : 'tns-btn-secondary'"
      :disabled="status === 'Running'"
      @click="startUpgrade"
    >
      <Spinner v-if="status === 'Running'" size="sm" />
      {{ buttonText }}
    </button>

    <!-- How the last job ended, whichever PINS page started it -->
    <p v-if="status !== 'Idle'" class="text-sm" :class="STATUS_COLORS[status]">
      {{ $t(`plugins.pins.status.${status.toLowerCase()}`) }}
    </p>
    <p v-if="status === 'Failed' && upgradeExitCode !== null" class="text-xs text-status-danger">
      {{ $t('plugins.pins.logs.upgradeFailed', { exitCode: upgradeExitCode }) }}
    </p>
    <p
      v-if="status === 'Unknown' && activeOperation === 'upgrade'"
      class="text-xs text-status-warn"
    >
      {{ $t('plugins.pins.upgradeStatusUnknown') }}
    </p>

    <FoldButton v-model="showLog" :label="$t('updates.log')" />
    <PinsTerminalOutput
      v-if="showLog"
      :logs="terminalLogs"
      @clear="pinsStore.clearTerminalLogs()"
    />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { useSequenceStore } from '@/store/sequenceStore';
import FoldButton from '@/components/helpers/FoldButton.vue';
import SettingRow from '@/components/helpers/SettingRow.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import PinsTerminalOutput from '../PinsTerminalOutput.vue';
import { usePinsJobRunner } from '../composables/usePinsJobRunner';
import { usePinsUpgrade } from '../composables/usePinsUpgrade';
import { usePinsUpdates } from '../composables/usePinsUpdates';

const STATUS_COLORS = {
  Running: 'text-accent',
  Success: 'text-status-ok',
  Failed: 'text-status-danger',
  Unknown: 'text-status-warn',
};

const { t } = useI18n();
const store = apiStore();
const sequenceStore = useSequenceStore();
const runner = usePinsJobRunner({ t });
const { pinsStore, status, activeOperation } = runner;
const { terminalLogs } = storeToRefs(pinsStore);
const { upgradeExitCode, startUpgrade } = usePinsUpgrade({ t, runner });
const {
  updatesCheckResult,
  isCheckingUpdates,
  updatesCheckError,
  availableUpdatePackages,
  checkUpdates,
} = usePinsUpdates({ t, runner, loadOnPins: true });

const showPackages = ref(false);
const showLog = ref(false);
const showCheckError = ref(false);
watch(
  () => status.value === 'Running',
  (running) => (showLog.value ||= running),
  { immediate: true }
);

const state = computed(() => {
  if (isCheckingUpdates.value) return { text: t('updates.checking') };
  if (updatesCheckError.value) return { dot: 'bg-status-warn', text: t('updates.pinsCheckFailed') };
  const count = availableUpdatePackages.value.length;
  if (count) return { dot: 'bg-accent', text: t('plugins.pins.updatesAvailable', { count }) };
  return updatesCheckResult.value
    ? { dot: 'bg-status-ok', text: t('updates.upToDate') }
    : { dot: 'bg-content-faint', text: t('updates.notChecked') };
});

const buttonText = computed(() => {
  if (status.value === 'Running' && activeOperation.value === 'upgrade') {
    return t('plugins.pins.upgrading');
  }
  return availableUpdatePackages.value.length
    ? t('updates.updateNow')
    : t('plugins.pins.startUpgrade');
});
</script>
