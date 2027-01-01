<template>
  <div class="flex flex-col gap-4">
    <p class="text-sm text-content">{{ v.IsLive ? L('liveIntro') : L('replayIntro') }}</p>

    <div class="flex flex-col gap-3">
      <HfSelectField
        :model-value="v.SourceMode"
        :label="L('source')"
        :help="H('sourceMode')"
        :options="enumOptions('SourceMode')"
        @change="emit('set', 'SourceMode', $event)"
      />
      <HfSelectField
        v-if="v.IsPerFilterEnabled"
        :model-value="v.TargetFilterName || ''"
        :label="L('targetFilter')"
        :help="H('targetFilter')"
        :options="(state.AvailableFilterNames || []).map((n) => ({ value: n, label: n }))"
        @change="emit('set', 'TargetFilterName', $event)"
      />
      <HfSelectField
        :model-value="v.OptimizeMode"
        :label="L('mode')"
        :help="H('optimizeMode')"
        :options="[
          { value: 'Optimize', label: L('modeOptimize') },
          { value: 'UseCurrentSettings', label: L('modeUseCurrent') },
        ]"
        @change="emit('set', 'OptimizeMode', $event)"
      />
      <HfToggleRow
        :model-value="!!v.StartFromCurrentSettings"
        :label="L('startFromCurrent')"
        :help="H('startFromCurrent')"
        :disabled="v.OptimizeMode !== 'Optimize'"
        @change="emit('set', 'StartFromCurrentSettings', $event)"
      />
      <HfToggleRow
        :model-value="!!v.DefocusAwareDonutDetection"
        :label="L('donutDetection')"
        :help="H('donutDetection')"
        @change="emit('set', 'DefocusAwareDonutDetection', $event)"
      />
      <HfToggleRow
        :model-value="!!v.OptimizeForAberrationInspection"
        :label="L('forInspection')"
        :help="H('forInspection')"
        @change="emit('set', 'OptimizeForAberrationInspection', $event)"
      />
      <HfToggleRow
        :model-value="!!v.GpuAccelerationEnabled"
        :label="L('gpuAcceleration')"
        :help="H('gpuAcceleration')"
        @change="emit('set', 'GpuAccelerationEnabled', $event)"
      />
    </div>

    <!-- Capture advice is based on the first attempt. -->
    <div v-if="v.IsReplay" class="flex flex-col gap-2">
      <p v-if="loadingRuns" class="text-sm text-content-muted">{{ L('loadingRuns') }}</p>
      <div v-else-if="runListFailed" class="flex flex-col gap-2">
        <p class="text-sm text-status-warn">{{ L('runListFailed') }}</p>
        <button type="button" class="tns-btn-secondary min-h-touch" @click="emit('retry')">
          {{ t('components.focuser.hocus.starDetection.retry') }}
        </button>
      </div>
      <p v-else-if="savedRuns.length === 0" class="text-sm text-status-warn">
        {{ L('noSavedRuns') }}
      </p>
      <template v-else>
        <label
          v-for="(path, index) in paths"
          :key="index"
          class="flex min-w-0 flex-col gap-1 text-sm font-medium text-content"
        >
          <span>{{ L('savedRun') }} {{ index + 1 }}</span>
          <select
            :id="`hf-opt-run-${index}`"
            class="tns-select min-w-0 truncate"
            :title="path"
            :value="savedRuns.includes(path) ? path : ''"
            @change="emit('source', index, $event.target.value)"
          >
            <option value="" disabled>{{ L('chooseSavedRun') }}</option>
            <option
              v-for="{ run, label } in runOptions"
              :key="run"
              :value="run"
              :disabled="run !== path && selectedRuns.has(run.toLowerCase())"
            >
              {{ label }}
            </option>
          </select>
        </label>
        <div
          v-if="v.RunCount && (savedRuns.length > 1 || paths.length > 1)"
          class="flex flex-wrap gap-2"
        >
          <button
            type="button"
            class="tns-btn-secondary w-auto! grow"
            :disabled="paths.length >= availableCount"
            @click="emit('set', 'RunCount', paths.length + 1)"
          >
            {{ L('addRun') }}
          </button>
          <button
            v-if="paths.length > 1"
            type="button"
            class="tns-btn-secondary w-auto! grow"
            @click="emit('set', 'RunCount', paths.length - 1)"
          >
            {{ L('removeRun') }}
          </button>
        </div>
      </template>
    </div>

    <div class="flex flex-col gap-1">
      <HfSelectField
        :model-value="v.SweepDetectionBinning"
        :label="L('detectionBinning')"
        :help="H('detectionBinningRec')"
        :options="enumOptions('SweepDetectionBinning')"
        @change="emit('set', 'SweepDetectionBinning', $event)"
      />
      <p
        v-if="v.SweepDetectionBinningRecommendationVisible && v.SweepDetectionBinningRecommendation"
        class="text-sm italic text-accent"
        :title="translateBinningDetail(v.SweepDetectionBinningRecommendationDetail, t)"
      >
        {{ translateBinningHint(v.SweepDetectionBinningRecommendation, t) }}
      </p>
    </div>

    <!-- Live sweep: what it will capture, plus the three things the user can change -->
    <div v-if="v.IsLive" class="flex flex-col gap-3">
      <p
        v-if="state.SequenceRunning"
        class="rounded-control border border-status-warn/40 bg-status-warn/10 p-2 text-sm text-status-warn"
      >
        {{ L('sequenceRunningLive') }}
      </p>
      <div class="grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2">
        <div v-for="row in liveReadouts" :key="row.key" :class="readoutRowClass">
          <span class="text-content-muted">{{ L(row.key) }}</span>
          <span class="text-content tabular-nums">{{ row.value ?? '--' }}</span>
        </div>
      </div>
      <HfNumberField
        :model-value="Number(v.FocusRecoverySteps ?? 0)"
        :label="L('focusRecovery')"
        :help="H('focusRecovery')"
        :min="0"
        :max="25"
        :step="1"
        :decimals="0"
        input-id="hf-opt-recovery"
        @change="emit('set', 'FocusRecoverySteps', $event)"
      />
      <HfNumberField
        :model-value="Number(v.LiveExposureSeconds ?? 1)"
        :label="L('exposure')"
        :help="H('liveExposure')"
        hint="s"
        :min="0.1"
        :max="600"
        :step="0.5"
        :decimals="1"
        input-id="hf-opt-exposure"
        @change="emit('set', 'LiveExposureSeconds', $event)"
      />
      <DirectoryBrowser
        :model-value="v.SaveFolderPath || ''"
        :label="L('saveFolder')"
        @update:model-value="emit('set', 'SaveFolderPath', $event)"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import HfSelectField from '../fields/HfSelectField.vue';
import HfToggleRow from '../fields/HfToggleRow.vue';
import HfNumberField from '../fields/HfNumberField.vue';
import DirectoryBrowser from '../DirectoryBrowser.vue';
import { translateBinningHint, translateBinningDetail } from '@/utils/hocusFocusBinningHint';
import { savedRunLabel } from './optimizerSources';

const props = defineProps({
  state: { type: Object, required: true },
  savedRuns: { type: Array, default: () => [] },
  runListFailed: { type: Boolean, default: false },
  loadingRuns: { type: Boolean, default: false },
});

const emit = defineEmits(['set', 'source', 'retry']);

const { t } = useI18n();
const L = (key) => t(`components.focuser.hocus.optimizer.${key}`);
const H = (key) => t(`components.focuser.hocus.optimizer.help.${key}`);

const v = computed(() => props.state.Values || {});
const paths = computed(() => props.state.SourcePaths ?? [null]);
const runOptions = computed(() =>
  props.savedRuns.map((run) => ({ run, label: savedRunLabel(run) }))
);

// Hocus Focus compares duplicate folders case-insensitively, including on Linux.
const selectedRuns = computed(() => new Set(paths.value.map((path) => path?.toLowerCase())));
const availableCount = computed(
  () => new Set(props.savedRuns.map((run) => run.toLowerCase())).size
);
const readoutRowClass =
  'flex items-center justify-between gap-3 border-b border-line py-1.5 text-sm';

// Options for the wizard's enum inputs, with its own display text where it has one.
function enumOptions(name) {
  return (props.state.EnumOptions?.[name] || []).map((o) => ({ value: o.Value, label: o.Label }));
}

const liveReadouts = computed(() => [
  { key: 'stepSize', value: v.value.SweepStepSize },
  { key: 'numberOfPoints', value: v.value.SweepPointCount },
  { key: 'captureBinning', value: v.value.SweepCaptureBinning },
  { key: 'filter', value: v.value.SweepFilterName },
  { key: 'gain', value: v.value.SweepGain },
  { key: 'totalFrames', value: v.value.SweepEstimatedFrames },
  { key: 'estimatedTime', value: v.value.SweepEstimatedDurationText },
]);
</script>
