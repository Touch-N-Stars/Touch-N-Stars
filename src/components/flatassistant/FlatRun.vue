<template>
  <!-- A run and what came of it: how far it is, what it measures, and every filter -->
  <div
    class="grid grid-cols-1 gap-3"
    :class="{ '@2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @2xl:items-start': showPicture }"
    data-testid="flat-run"
  >
    <section class="tns-card flex flex-col gap-3" :class="{ '@2xl:col-start-2': showPicture }">
      <template v-if="flatsStore.isRunning">
        <div class="flex items-center gap-2" role="status">
          <Spinner size="sm" class="shrink-0 text-accent" />
          <p class="min-w-0 flex-1 text-lg font-semibold tabular-nums text-content">{{ step }}</p>
        </div>
        <div class="h-2 w-full overflow-hidden rounded-full bg-surface-3">
          <div
            class="h-2 rounded-full bg-accent transition-all duration-500"
            :style="{ width: `${percent}%` }"
          />
        </div>
        <p v-if="exposure !== null" class="text-sm tabular-nums text-content-muted">
          {{ $t('components.flatassistant.status_exposure_live', { time: exposure }) }}
        </p>
        <FlatLevel v-if="target" v-bind="target" />
      </template>
      <div v-else-if="outcome" class="flex items-start gap-2" :class="outcomeClass" role="status">
        <component :is="outcomeIcon" class="h-6 w-6 shrink-0" />
        <p class="min-w-0 flex-1 text-base font-semibold break-words">{{ outcome.message }}</p>
      </div>

      <ul v-if="rows.length > 1 || problems" class="flex flex-col gap-2 border-t border-line pt-3">
        <li v-for="row in rows" :key="row.key" class="text-sm" :data-state="row.state">
          <div class="flex items-center gap-2">
            <component
              :is="ICONS[row.state].icon"
              class="h-5 w-5 shrink-0"
              :class="ICONS[row.state].class"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate font-medium text-content">
              {{ row.name || $t('components.simpleMode.steps.flats.noFilter') }}
            </span>
            <span class="tabular-nums text-content-muted">{{ row.done }} / {{ row.total }}</span>
          </div>
          <p v-if="PROBLEMS.includes(row.state)" class="pl-7 text-status-warn">
            {{ row.error || $t(`components.simpleMode.steps.flats.result.${row.state}`) }}
          </p>
        </li>
      </ul>
    </section>

    <section
      v-if="showPicture"
      class="overflow-hidden rounded-card border border-line @2xl:col-start-1 @2xl:row-start-1"
    >
      <LastImage />
    </section>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  StopCircleIcon,
} from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import FlatLevel from './FlatLevel.vue';
import LastImage from './LastImage.vue';
import { lastFlatExposure } from './flatExposure';
import { useFlatassistantStore } from '@/store/flatassistantStore';
import { useImagetStore } from '@/store/imageStore';
import { apiStore } from '@/store/store';

const { setup, rows } = defineProps({
  // useFlatSetup()
  setup: { type: Object, required: true },
  // flatRunRows()
  rows: { type: Array, required: true },
});

const { t } = useI18n();
const store = apiStore();
const imageStore = useImagetStore();
const flatsStore = useFlatassistantStore();

const PROBLEMS = ['dim', 'bright', 'failed'];
const WARNING = { icon: ExclamationTriangleIcon, class: 'text-status-warn' };
const ICONS = {
  pending: { icon: ClockIcon, class: 'text-content-faint' },
  running: { icon: ArrowPathIcon, class: 'text-accent' },
  success: { icon: CheckCircleIcon, class: 'text-status-ok' },
  stopped: { icon: StopCircleIcon, class: 'text-content-muted' },
  dim: WARNING,
  bright: WARNING,
  failed: WARNING,
};
const problems = computed(() => rows.some((row) => PROBLEMS.includes(row.state)));

// --- Running --------------------------------------------------------------------------------
const status = computed(() => flatsStore.status);
const darks = computed(() => flatsStore.currentRunType === 'darks');
const taken = computed(() => Math.max(0, Number(status.value.CompletedIterations) || 0));
const planned = computed(() => Math.max(0, Number(status.value.TotalIterations) || 0));
const percent = computed(() =>
  planned.value ? Math.min(100, Math.round((taken.value / planned.value) * 100)) : 0
);
const step = computed(() => {
  if (status.value.WaitingForCover) return t('components.flatassistant.status_waiting_cover');
  const name = setup.nameOf(flatsStore.currentFilterId);
  const kind = darks.value ? t('components.flatassistant.darkFlats') : '';
  // Until the first flat the right exposure or brightness is still being looked for
  const progress =
    taken.value || darks.value
      ? `${taken.value} / ${planned.value}`
      : t('components.flatassistant.status_running_unknown');
  return [name, kind, progress].filter(Boolean).join(' · ');
});

// From the newest saved picture, so only once this filter has one; the search saves none
const exposure = computed(() =>
  status.value.WaitingForCover || !taken.value
    ? null
    : lastFlatExposure(store.imageHistoryInfo, darks.value)
);
// The plugin does not report the target, but the run was started with the values of the profile
const target = computed(() => {
  if (darks.value) return null;
  const { histogramMean, meanTolerance } = setup.configOf(flatsStore.currentFilterId);
  return { histogramMean, meanTolerance };
});

// The app's newest picture is a flat only once the run has saved one, and after the run only as
// long as this view has followed it
const followed = ref(false);
watch(
  () => flatsStore.isRunning,
  (running) => {
    if (running) followed.value = true;
  },
  { immediate: true }
);
const showPicture = computed(
  () => Boolean(imageStore.imageData) && followed.value && rows.some((row) => row.done > 0)
);

// --- Finished -------------------------------------------------------------------------------
const outcome = computed(() => flatsStore.lastRunOutcome);
const good = computed(() => ['success', 'info'].includes(outcome.value?.type));
const outcomeClass = computed(() => (good.value ? 'text-status-ok' : 'text-status-warn'));
const outcomeIcon = computed(() => (good.value ? CheckCircleIcon : ExclamationTriangleIcon));
</script>
