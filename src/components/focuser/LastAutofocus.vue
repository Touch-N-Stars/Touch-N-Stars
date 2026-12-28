<template>
  <!-- The last autofocus: its curve and what came out -->
  <div
    class="overflow-hidden rounded-card border border-line bg-surface-1"
    data-testid="last-autofocus"
  >
    <!-- The report does not say that a run has failed, so its curve would look like a good one -->
    <div v-if="failed" class="p-3">
      <div class="rounded-card bg-status-warn/10 px-3 py-2 text-status-warn">
        <p class="font-semibold">{{ t('components.focuser.run.notFound') }}</p>
        <p v-if="failure" class="text-sm">{{ failure }}</p>
      </div>
    </div>

    <template v-else-if="run">
      <div class="px-2 pt-2">
        <HfAfChart :run="run" :position="store.focuserInfo.Position ?? null" compact />
      </div>
      <div class="flex flex-col gap-1.5 border-t border-line px-3 pt-2">
        <p class="text-sm text-content-muted">
          <span class="font-semibold text-content">
            {{ t('components.focuser.last_autofocus') }}
          </span>
          <template v-for="part in origin" :key="part"> · {{ part }}</template>
        </p>
        <dl class="flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
          <div v-for="{ label, value } in values" :key="label" class="flex gap-1.5">
            <dt class="text-content-muted">{{ label }}</dt>
            <dd class="font-semibold tabular-nums text-content">{{ value }}</dd>
          </div>
        </dl>
        <button
          type="button"
          class="flex min-h-10 items-center gap-1 self-start text-sm text-content-muted"
          :aria-expanded="showDetails"
          data-testid="last-autofocus-details"
          @click="showDetails = !showDetails"
        >
          {{ t('components.focuser.last.details') }}
          <ChevronDownIcon
            class="h-4 w-4 transition-transform"
            :class="{ 'rotate-180': showDetails }"
          />
        </button>
        <HfAfDetails v-if="showDetails" :run="run" class="pb-3" />
      </div>
    </template>

    <div
      v-else
      class="flex min-h-[var(--af-chart-height)] flex-col gap-3 items-center justify-center p-4 text-center text-sm text-content-muted"
    >
      <Spinner v-if="!loaded" class="text-accent" />
      <template v-else>
        <p>{{ t('components.focuser.last.none') }}</p>
        <slot name="none" />
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import HfAfChart from './HfAfChart.vue';
import HfAfDetails from './HfAfDetails.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { apiStore } from '@/store/store';
import { restoredPosition } from '@/utils/autofocusRun';

const { run, loaded, failed } = defineProps({
  // From useLastAutofocusRun()
  run: { type: Object, default: null },
  loaded: { type: Boolean, default: false },
  // Whether the newest run found no focus
  failed: { type: Boolean, default: false },
});

const { t, locale } = useI18n();
const store = apiStore();
const showDetails = ref(false);

const failure = computed(() => {
  const text = store.focuserAfInfo.afErrorText;
  const position = restoredPosition(text);
  return position === null ? text : t('components.focuser.run.goesBackTo', { position });
});

// When and through which filter; the day only when it was another one
const origin = computed(() => {
  const date = new Date(run.Timestamp);
  if (isNaN(date)) return [run.Filter].filter(Boolean);
  const today = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleString(locale.value, {
    ...(today ? {} : { day: '2-digit', month: '2-digit' }),
    hour: '2-digit',
    minute: '2-digit',
  });
  return [time, run.Filter].filter(Boolean);
});

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

const values = computed(() => {
  const { FinalHFR, EstimatedFinalHFR, FinalFocuserPosition, Temperature } = run;
  const out = [];
  const hfr = FinalHFR ?? EstimatedFinalHFR;
  if (isNumber(hfr)) out.push({ label: 'HFR', value: hfr.toFixed(2) });
  if (isNumber(FinalFocuserPosition)) {
    out.push({ label: t('components.focuser.run.position'), value: FinalFocuserPosition });
  }
  // The focus drifts with the temperature: how much has changed tells whether a new run is due
  const now = store.focuserInfo.Temperature;
  if (isNumber(now) && isNumber(Temperature)) {
    const change = now - Temperature;
    const sign = change >= 0.05 ? '+' : change <= -0.05 ? '−' : '±';
    out.push({
      label: t('components.focuser.last.since'),
      value: `${sign}${Math.abs(change).toFixed(1)} °C`,
    });
  }
  return out;
});
</script>
