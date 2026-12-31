<template>
  <section class="mt-4 flex flex-col gap-4 text-content">
    <div class="tns-card flex flex-col gap-3">
      <h2 class="tns-section-title flex items-center gap-2">
        <span v-if="learning && !refreshFailed" class="tns-dot bg-status-ok"></span>
        {{ label('learning') }}
      </h2>
      <p class="text-sm text-content-muted">{{ label('description') }}</p>
      <p v-if="status?.StorageError" class="text-status-danger" role="alert">
        {{ label('storageError') }}
      </p>
      <p
        v-if="refreshFailed && (learning || message !== 'unavailable')"
        class="text-status-danger"
        role="status"
      >
        {{ label('unavailable') }}
      </p>
      <Spinner v-if="loading && !status" class="mx-auto" />
      <p v-else-if="!learning" role="status">{{ label(message) }}</p>
      <template v-else>
        <dl class="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
          <div>
            <dt class="tns-label">{{ t('components.focuser.hf.temperature') }}</dt>
            <dd class="text-lg font-semibold">{{ number(status.Temperature) }} °C</dd>
          </div>
          <div>
            <dt class="tns-label">{{ label('samples') }}</dt>
            <dd class="text-lg font-semibold">{{ status.Samples }}</dd>
          </div>
          <div>
            <dt class="tns-label">{{ label('coefficient') }}</dt>
            <dd class="text-lg font-semibold">{{ number(status.Coefficient) }}</dd>
          </div>
          <div>
            <dt class="tns-label">{{ label('lastSample') }}</dt>
            <dd class="text-lg font-semibold">{{ time(status.LastSample) }}</dd>
          </div>
        </dl>
        <p v-if="status.TelescopeNameMissing" class="text-sm text-content-muted">
          {{ label('unnamed') }}
        </p>
        <p v-if="status.CoolingTimeConstantMinutes != null" class="text-sm">
          {{ label('cooling', { minutes: number(status.CoolingTimeConstantMinutes) }) }}
        </p>
        <p v-if="status.Prediction == null" class="text-sm">{{ label('collecting') }}</p>
        <div
          v-else
          class="flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3"
        >
          <span class="break-words min-w-0"
            >{{ label('prediction') }} · {{ status.Filter || '—' }}</span
          >
          <strong class="text-xl tabular-nums text-accent">
            <template v-if="Number.isFinite(status.PredictionUncertaintySteps)">
              {{ number(status.Prediction) }} ± {{ steps(status.PredictionUncertaintySteps) }}
            </template>
            <template v-else>{{ steps(status.Prediction) }}</template>
          </strong>
        </div>
      </template>
    </div>

    <div v-if="history.length" class="tns-card flex flex-col gap-3">
      <h3 class="tns-section-title">{{ label('history') }}</h3>
      <p v-if="errors.count" class="text-sm">
        {{ label('meanError', { count: errors.count, value: steps(errors.mean) }) }}
      </p>
      <p v-if="errors.paired" class="text-sm text-content-muted">
        {{
          label('comparison', {
            count: errors.paired,
            thermal: steps(errors.thermal),
            direct: steps(errors.direct),
          })
        }}
      </p>
      <table class="w-full table-fixed wrap-anywhere text-right text-xs sm:text-sm tabular-nums">
        <thead class="text-content-muted">
          <tr>
            <th class="text-left">{{ t('components.focuser.hf.filter') }}</th>
            <th>{{ label('measured') }}</th>
            <th>{{ label('predicted') }}</th>
            <th>{{ label('error') }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          <tr v-for="row in history" :key="row.Time">
            <td class="text-left py-2">
              <strong>{{ row.Filter || '—' }}</strong>
              <span class="block text-content-muted">{{ time(row.Time, true) }}</span>
            </td>
            <td>
              {{ number(row.Position)
              }}<span class="block text-content-muted">{{ number(row.Temperature) }} °C</span>
            </td>
            <td>{{ number(row.Predicted) }}</td>
            <td>{{ row.Error > 0 ? '+' : '' }}{{ number(row.Error) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import Spinner from '@/components/helpers/Spinner.vue';
import { getBackendLanguageCode } from '@/i18n';
import { focusErrors } from '@/composables/usePredictiveFocus';

const props = defineProps({
  loading: Boolean,
  refreshFailed: Boolean,
  status: { type: Object, default: null },
});
const { t, locale } = useI18n();
const language = computed(() => getBackendLanguageCode(locale.value) ?? undefined);
const label = (key, values = {}) => t(`components.focuser.predictive.${key}`, values);
const learning = computed(() => props.status?.State === 'learning');
const message = computed(() =>
  ['waiting', 'noSensor'].includes(props.status?.State) ? props.status.State : 'unavailable'
);
const history = computed(() => (Array.isArray(props.status?.History) ? props.status.History : []));
const errors = computed(() => focusErrors(history.value));

function number(value, digits = 1) {
  return Number.isFinite(value)
    ? value.toLocaleString(language.value, { useGrouping: false, maximumFractionDigits: digits })
    : '—';
}

function steps(value) {
  return label('steps', { value: number(value) });
}

function time(value, date = false) {
  return Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString(language.value, {
        ...(date ? { day: 'numeric', month: 'short' } : {}),
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
}
</script>
