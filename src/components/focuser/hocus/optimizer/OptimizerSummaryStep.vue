<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <p class="text-base font-semibold text-content">{{ L('complete') }}</p>
      <p v-if="v.HasSummaryFilter" class="text-sm text-content-muted">
        {{ L('filter') }}: <span class="text-content">{{ v.SummaryFilterName }}</span>
      </p>
    </div>

    <div v-if="canSelectRun" class="flex flex-col gap-2 text-sm text-content-muted">
      <p>
        {{ t('components.focuser.hocus.optimizer.multiRunDetails', { count: summary.RunCount }) }}
      </p>
      <section
        v-if="comparisons.length"
        aria-labelledby="hf-opt-compare"
        class="flex flex-col gap-2"
      >
        <h4 id="hf-opt-compare" :class="subheadingClass">{{ L('runComparison') }}</h4>
        <p>{{ comparisonLabel }}</p>
        <div class="overflow-hidden rounded-control border border-line">
          <div :class="comparisonGrid" class="bg-surface-2">
            <span class="hidden sm:block">{{ L('savedRun') }}</span>
            <span class="text-right">{{ L('stars') }}</span>
            <span class="text-right">σ</span>
          </div>
          <button
            v-for="(row, index) in comparisons"
            :id="`hf-opt-compare-${index}`"
            :key="index"
            type="button"
            :title="state.SourcePaths[index]"
            :aria-pressed="v.SelectedRunIndex === index"
            :class="[
              comparisonGrid,
              v.SelectedRunIndex === index
                ? 'bg-accent/15 border-l-accent'
                : 'border-l-transparent hover:bg-surface-2',
            ]"
            class="min-h-touch w-full border-t border-l-4 border-t-line text-left text-content"
            @click="emit('set', 'SelectedRunIndex', index)"
          >
            <span class="col-span-2 break-all sm:col-span-1">
              <strong>{{ index + 1 }}</strong> · {{ savedRunLabel(state.SourcePaths[index]) }}
            </span>
            <span class="text-right wrap-anywhere">{{
              pair(row.CurrentStars, row.ResultStars, integers)
            }}</span>
            <span class="text-right wrap-anywhere">{{
              pair(row.CurrentSigma, row.ResultSigma, decimals)
            }}</span>
          </button>
          <div
            class="flex flex-wrap justify-between gap-2 border-t border-line bg-surface-2 p-2 font-semibold text-content"
          >
            <span>{{ L('meanSigma') }}</span>
            <span class="tabular-nums">{{ meanPrecision }}</span>
          </div>
        </div>
        <p>{{ L('runTotals') }}</p>
      </section>
      <label v-else class="flex min-w-0 flex-col gap-1 font-medium text-content">
        {{ L('savedRun') }}
        <select
          id="hf-opt-result-run"
          class="tns-select min-w-0 truncate"
          :value="v.SelectedRunIndex"
          :title="state.SourcePaths[v.SelectedRunIndex]"
          @change="selectRun"
        >
          <option v-for="(path, index) in state.SourcePaths" :key="index" :value="index">
            {{ index + 1 }} · {{ savedRunLabel(path) }}
          </option>
        </select>
      </label>
    </div>
    <div v-else-if="summary.RunCount > 1" class="text-sm text-content-muted">
      <p>
        {{ t('components.focuser.hocus.optimizer.multiRunSummary', { count: summary.RunCount }) }}
      </p>
      <p class="break-all">{{ state.SourcePaths?.[0] }}</p>
    </div>

    <!-- Which settings the chart and the summary describe; Accept applies this one -->
    <HfSelectField
      v-if="v.HasOptimized"
      :model-value="v.SelectedVariant"
      :label="L('variant')"
      :help="H('variant')"
      :options="variantOptions"
      @change="emit('set', 'SelectedVariant', $event)"
    />

    <p v-if="v.ShowNoImprovementNote" :class="noteClass">{{ v.OptimizerNoImprovementNote }}</p>
    <p v-if="!v.SelectedRunIndex && v.HasExposureBlock && v.LowSignalChartNote" :class="noteClass">
      {{ v.LowSignalChartNote }}
    </p>
    <p v-if="!v.SelectedRunIndex && v.HasUndersampledStarsNote" :class="noteClass">
      {{ v.UndersampledStarsChartNote }}
    </p>

    <p v-if="canSelectRun && !v.HasSelectedCurve" :class="noteClass">{{ L('noRunFit') }}</p>
    <OptimizerCurveChart
      v-if="
        state.SelectedCurve &&
        (v.HasSelectedCurve || (canSelectRun && state.SelectedCurve.Points?.length))
      "
      :curve="state.SelectedCurve"
      :stars="state.StarsPerFrame"
    />

    <div class="flex flex-col">
      <div :class="rowClass">
        <span class="text-content-muted">{{ L('focusPrecision') }}</span>
        <span class="text-right text-content">{{ selectedPrecision }}</span>
      </div>
      <div
        v-if="v.HasSelectedCurve && state.SelectedCurve?.PositionsChecked != null"
        :class="rowClass"
      >
        <span class="flex items-center gap-1 text-content-muted">
          {{ L('repeatedStars') }}
          <InfoModal
            :title="L('repeatedStars')"
            :message="L('positionConsistency')"
            size="w-4 h-4"
          />
        </span>
        <span class="text-right text-content tabular-nums" id="hf-opt-repeated">
          {{ positionSummary }}
        </span>
      </div>
      <div v-if="summary.HasFeedbackComparison" :class="rowClass">
        <span class="text-content-muted">{{ L('vsOptimized') }}</span>
        <span class="text-right text-content">{{
          formatStages([summary.PriorSigmaFocus, summary.BestSigmaFocus], decimals)
        }}</span>
      </div>
      <div v-if="v.HasRunDuration" :class="rowClass">
        <span class="text-content-muted">{{ L('optimizationTime') }}</span>
        <span class="text-right text-content tabular-nums">{{ v.RunDurationText }}</span>
      </div>
    </div>

    <!-- Stars found on each frame, and how that changed -->
    <div v-if="v.HasStarsPerFrame" class="flex flex-col gap-2">
      <h4 :class="subheadingClass">{{ starsHeading }}</h4>
      <p v-if="canSelectRun" class="break-all text-sm text-content-muted">
        {{ savedRunLabel(state.SourcePaths[v.SelectedRunIndex]) }}
      </p>
      <HfDataTable :columns="starsColumns" :rows="state.StarsPerFrame || []" />
    </div>

    <!-- Star signal / exposure advice -->
    <div v-if="v.HasExposureBlock" class="flex flex-col gap-2">
      <h4 :class="subheadingClass">
        {{ L('starSignal') }}
        <InfoModal :title="L('starSignal')" :message="H('starSignal')" size="w-4 h-4" />
      </h4>
      <div v-if="v.HasRecommendedExposure" :class="rowClass">
        <span class="text-content-muted">{{ L('recommendedExposure') }}</span>
        <span class="text-right text-content" :title="v.ExposureDerivationDetail">
          {{ v.RecommendedExposureText }}
        </span>
      </div>
      <p v-if="v.HasExposureBody" class="text-sm text-content">{{ v.ExposureBodyText }}</p>
    </div>

    <!-- Auto-focus sweep settings the run recommends -->
    <div class="flex flex-col gap-2">
      <h4 :class="subheadingClass">{{ L('autoFocusSettings') }}</h4>
      <div :class="rowClass">
        <span class="text-content-muted">{{ L('recommendedStepSize') }}</span>
        <span class="text-right text-content">{{ summary.StepSizeText || '--' }}</span>
      </div>
      <div :class="rowClass">
        <span class="text-content-muted">{{ L('recommendedOffsetSteps') }}</span>
        <span class="text-right text-content">{{ summary.OffsetStepsText || '--' }}</span>
      </div>
      <div v-if="v.CanApplyExposureTime" :class="rowClass">
        <span class="text-content-muted">{{ L('exposure') }}</span>
        <span class="text-right text-content">{{ v.SweepExposureChangeText }}</span>
      </div>
      <HfToggleRow
        :model-value="!!v.ApplyRecommendedStepSize"
        :label="v.ApplyRecommendedSettingsLabel || L('applyRecommended')"
        :help="H('applyStepSize')"
        :disabled="!v.CanApplyRecommendedStepSize"
        @change="emit('set', 'ApplyRecommendedStepSize', $event)"
      />
    </div>

    <!-- Live runs: re-capture at a better exposure and optimize again -->
    <div v-if="v.ShowCaptureNewSweep" class="flex flex-col gap-2">
      <p v-if="v.CaptureNewSweepCarriesText" class="text-sm text-content">
        {{ v.CaptureNewSweepCarriesText }}
      </p>
      <HfNumberField
        :model-value="Number(v.RecaptureExposureSeconds ?? 1)"
        :label="L('newSweepExposure')"
        hint="s"
        :min="0.1"
        :max="600"
        :step="0.5"
        :decimals="1"
        input-id="hf-opt-recapture"
        @change="emit('set', 'RecaptureExposureSeconds', $event)"
      />
      <button
        class="tns-btn-secondary"
        :disabled="!canRun('CaptureNewSweepCommand') || state.SequenceRunning"
        @click="emit('command', 'CaptureNewSweepCommand')"
      >
        {{ L('captureNewSweep') }}
      </button>
    </div>

    <!-- Detection binning recommendation from this run -->
    <div v-if="v.HasDetectionBinningBlock" class="flex flex-col gap-2">
      <h4 :class="subheadingClass">{{ L('detectionBinning') }}</h4>
      <div :class="rowClass">
        <span class="text-content-muted">{{ L('recommendedFactor') }}</span>
        <span class="text-right text-content">{{ v.DetectionBinningRecommendationText }}</span>
      </div>
      <p v-if="v.HasDetectionBinningBody" class="text-sm text-content">
        {{ v.DetectionBinningBodyText }}
      </p>
      <button
        v-if="v.ShowOptimizeAgainAtRecommendedBinning"
        class="tns-btn-secondary"
        :disabled="!canRun('OptimizeAgainAtRecommendedBinningCommand')"
        @click="emit('command', 'OptimizeAgainAtRecommendedBinningCommand')"
      >
        {{ v.OptimizeAgainAtRecommendedBinningText }}
      </button>
    </div>

    <p v-if="v.HasContinueOptimizingAdvice" class="text-sm text-content">
      {{ v.ContinueOptimizingAdviceText }}
    </p>

    <!-- What the optimizer changed -->
    <div class="flex flex-col gap-2">
      <h4 :class="subheadingClass">{{ L('changedParameters') }}</h4>
      <p v-if="v.HasRoundsSummary" class="text-sm text-content-muted">{{ v.RoundsSummaryText }}</p>
      <HfDataTable
        :columns="changedColumns"
        :rows="state.ChangedParameters || []"
        :empty-text="L('noChangedParameters')"
      />
    </div>

    <p class="text-xs text-content-muted">{{ L('acceptHint') }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import InfoModal from '@/components/helpers/infoModal.vue';
import HfSelectField from '../fields/HfSelectField.vue';
import HfToggleRow from '../fields/HfToggleRow.vue';
import HfNumberField from '../fields/HfNumberField.vue';
import HfDataTable from '../fields/HfDataTable.vue';
import OptimizerCurveChart from './OptimizerCurveChart.vue';
import { formatStages, meanSigma, savedRunLabel } from './optimizerSources';

const props = defineProps({
  state: { type: Object, required: true },
});

const emit = defineEmits(['set', 'command']);

const { t, locale } = useI18n();
const L = (key) => t(`components.focuser.hocus.optimizer.${key}`);
const H = (key) => t(`components.focuser.hocus.optimizer.help.${key}`);

const v = computed(() => props.state.Values || {});
const summary = computed(() => props.state.Summary || {});
const canSelectRun = computed(
  () =>
    props.state.CanSelectRun &&
    summary.value.RunCount > 1 &&
    props.state.SourcePaths?.length === summary.value.RunCount &&
    Number.isInteger(v.value.SelectedRunIndex)
);

const comparisons = computed(() =>
  props.state.RunComparisons?.length === summary.value.RunCount ? props.state.RunComparisons : []
);
const comparisonGrid =
  'grid grid-cols-2 items-center gap-x-2 gap-y-1 px-2 py-2 tabular-nums sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr]';
const hasResult = computed(() => v.value.HasOptimized || v.value.IsFeedbackVariant);
const comparisonLabel = computed(() => {
  const result = v.value.IsFeedbackVariant ? L('variantFeedback') : L('variantOptimized');
  return hasResult.value ? `${L('variantCurrent')} → ${result}` : L('variantCurrent');
});
const integers = computed(() => new Intl.NumberFormat(locale.value));
const decimals = computed(
  () => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
);
const pair = (current, result, formatter) =>
  formatStages(hasResult.value ? [current, result] : [current], formatter);
const meanPrecision = computed(() =>
  pair(
    meanSigma(comparisons.value, 'CurrentSigma'),
    meanSigma(comparisons.value, 'ResultSigma'),
    decimals.value
  )
);
const selectedPrecision = computed(() =>
  v.value.FocusSigmaStages?.length
    ? formatStages(v.value.FocusSigmaStages, decimals.value)
    : v.value.FocusPrecisionText || '—'
);

const positionSummary = computed(() => {
  const { PositionsRepeated: repeated, PositionsChecked: checked } = props.state.SelectedCurve;
  if (!checked) return L('positionUnavailable');
  const percent = new Intl.NumberFormat(locale.value, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  return `${integers.value.format(repeated)} / ${integers.value.format(checked)} (${percent.format(repeated / checked)})`;
});

function selectRun(event) {
  const index = Number(event.target.value);
  // Keep the label in sync with the chart until the server returns both new data sets.
  event.target.value = String(v.value.SelectedRunIndex);
  emit('set', 'SelectedRunIndex', index);
}

const rowClass = 'flex items-center justify-between gap-3 border-b border-line py-1.5 text-sm';
const subheadingClass = 'flex items-center gap-1 text-sm font-semibold text-content';
const noteClass =
  'rounded-control border border-status-warn/40 bg-status-warn/10 p-2 text-sm text-status-warn';

const canRun = (name) => !!props.state.Commands?.[name]?.CanExecute;

const variantOptions = computed(() => {
  const options = [
    { value: 'Current', label: L('variantCurrent') },
    { value: 'Optimized', label: L('variantOptimized') },
  ];
  if (v.value.HasFeedback) options.push({ value: 'Feedback', label: L('variantFeedback') });
  return options;
});

const starsHeading = computed(() => {
  const variant = variantOptions.value.find(({ value }) => value === v.value.SelectedVariant);
  if (!variant || variant.value === 'Current') return L('stars');
  return `${L('stars')} (${L('variantCurrent')} → ${variant.label})`;
});

const starsColumns = computed(() => [
  { key: 'FocuserPosition', label: L('focuserPosition'), align: 'left', format: 'int' },
  { key: 'CountsText', label: L('stars') },
  { key: 'DeltaText', label: L('change') },
]);

const changedColumns = computed(() => [
  { key: 'Name', label: L('parameter'), align: 'left' },
  { key: 'Trajectory', label: L('currentToOptimized') },
]);
</script>
