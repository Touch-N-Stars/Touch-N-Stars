<template>
  <!-- Follows its own width: beside each other on a phone held sideways, also inside the window -->
  <div class="@container w-full" data-testid="autofocus-run">
    <div class="grid grid-cols-1 gap-3 @lg:grid-cols-2 @lg:items-start @lg:gap-5">
      <!-- Mounted from the start: it fetches the run. Its empty axes say nothing before the first point. -->
      <div class="relative">
        <div :class="{ invisible: !run.points.length }">
          <AfShowGraph
            :position="running ? focuserPosition : null"
            :compact="compact"
            @run="hfRun = $event"
          />
        </div>
        <p
          v-if="!run.points.length"
          class="absolute inset-0 flex items-center justify-center rounded-card border border-dashed border-line-strong p-4 text-center text-sm text-content-muted"
        >
          {{ running ? t(`${K}.firstPoint`) : t(`${K}.noPoints`) }}
        </p>
      </div>

      <div class="flex min-w-0 flex-col gap-3 @lg:gap-2">
        <template v-if="running">
          <div class="flex flex-col gap-2">
            <p class="font-semibold text-content">{{ stepText }}</p>
            <!-- One bar for many points: their single pieces would be too thin on a phone -->
            <div
              v-if="run.total > MAX_PIECES"
              class="h-1.5 overflow-hidden rounded-full bg-surface-3"
              aria-hidden="true"
            >
              <div
                class="h-full bg-accent"
                :style="{ width: `${(run.points.length / run.total) * 100}%` }"
              ></div>
            </div>
            <div v-else class="flex gap-1" aria-hidden="true">
              <span
                v-for="index in run.total"
                :key="index"
                class="h-1.5 flex-1 rounded-full"
                :class="
                  index <= run.points.length
                    ? 'bg-accent'
                    : index === run.points.length + 1 && run.step === 'point'
                      ? 'animate-pulse bg-accent/50'
                      : 'bg-surface-3'
                "
              ></span>
            </div>
            <!-- min-h: the action is missing for moments, the rows below must not move -->
            <p
              class="min-h-5 text-sm tabular-nums text-content-muted"
              :class="{ truncate: compact }"
              data-testid="autofocus-action"
            >
              {{ actionText }}
            </p>
          </div>
          <dl :class="compact ? 'flex flex-wrap gap-x-4 text-sm' : 'grid grid-cols-3 gap-2'">
            <div
              v-for="{ label, value } in liveValues"
              :key="label"
              :class="{ 'flex gap-1.5': compact }"
            >
              <dt :class="compact ? 'text-content-muted' : 'tns-label'">{{ label }}</dt>
              <dd class="font-semibold tabular-nums text-content">{{ value }}</dd>
            </div>
          </dl>
        </template>

        <template v-else-if="run.phase === 'done'">
          <div class="rounded-card bg-status-ok/10 px-3 py-2 text-status-ok">
            <p class="font-semibold">{{ t(`${K}.found`) }}</p>
            <p v-if="result" class="text-sm tabular-nums">
              {{ t(`${K}.position`) }} {{ result.position
              }}<template v-if="result.hfr !== null"> · HFR {{ result.hfr.toFixed(2) }}</template>
            </p>
          </div>
          <dl v-if="result" class="grid grid-cols-3 gap-2">
            <div v-for="{ label, value } in resultValues" :key="label">
              <dt class="tns-label">{{ label }}</dt>
              <dd class="font-semibold tabular-nums text-content">{{ value }}</dd>
            </div>
          </dl>
        </template>

        <p
          v-else-if="cancelled"
          class="rounded-card border border-line bg-surface-2 px-3 py-2 text-sm text-content"
        >
          {{ t('components.simpleMode.steps.focus.cancelled') }}
        </p>

        <div v-else class="rounded-card bg-status-warn/10 px-3 py-2 text-status-warn">
          <p class="font-semibold">{{ t(`${K}.notFound`) }}</p>
          <p v-if="reason" class="text-sm">{{ reason }}</p>
          <p class="text-sm">
            {{
              restoredTo === null
                ? t(`${K}.goesBack`)
                : t(`${K}.goesBackTo`, { position: restoredTo })
            }}
          </p>
        </div>

        <!-- Compact: the messages and the way to end the run share a line -->
        <div class="flex gap-3" :class="compact ? 'flex-wrap items-center' : 'flex-col'">
          <button
            type="button"
            class="flex min-h-touch items-center gap-1 self-start text-sm text-content-muted"
            :aria-expanded="showLog"
            @click="showLog = !showLog"
          >
            {{ t(`${K}.log`) }}
            <ChevronDownIcon
              class="h-4 w-4 transition-transform"
              :class="{ 'rotate-180': showLog }"
            />
          </button>
          <div
            v-if="showLog"
            class="w-full rounded-card border border-line bg-surface-2 p-3 text-sm"
            :class="{ 'order-last': compact }"
          >
            <AfStatus />
          </div>

          <slot :running="running" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import AfShowGraph from './AfShowGraph.vue';
import AfStatus from './AfStatus.vue';
import { useCurrentActivity } from '@/composables/useActivity';
import { useAutofocusRun } from '@/composables/useAutofocusRun';
import { apiStore } from '@/store/store';

const { compact } = defineProps({
  // For the page, where the run shares the screen with navigation and status bar
  compact: { type: Boolean, default: false },
});
const emit = defineEmits(['phase']);

const K = 'components.focuser.run';
const MAX_PIECES = 25;
const { t } = useI18n();
const store = apiStore();

const hfRun = ref(null);
const showLog = ref(false);
const { run, result, cancelled, restoredTo, reason, lastHfr, lastLogEntry } =
  useAutofocusRun(hfRun);
const activity = useCurrentActivity();

const running = computed(() => run.value.phase === 'running');
watch(
  () => run.value.phase,
  (phase) => emit('phase', phase),
  { immediate: true }
);
const focuserPosition = computed(() => store.focuserInfo?.Position ?? null);

const stepText = computed(() => {
  if (run.value.step === 'start') return t(`${K}.start`);
  if (run.value.step === 'check') return t(`${K}.check`);
  return t(`${K}.point`, { current: run.value.points.length + 1, total: run.value.total });
});

// PINS says what it does with a countdown; from a stock N.I.N.A. only the log lines are known
const actionText = computed(() => {
  if (store.isPINS) return activity.value?.text ?? '';
  if (lastLogEntry.value?.kind === 'exposure') return t('components.tppa.capture_running');
  if (lastLogEntry.value?.kind === 'move') return t(`${K}.moving`);
  return '';
});

const hfrText = (value) => (value ? value.toFixed(2) : '–');
const liveValues = computed(() => [
  // The page has the position in its header
  ...(compact ? [] : [{ label: t(`${K}.position`), value: focuserPosition.value ?? '–' }]),
  { label: t(`${K}.lastHfr`), value: hfrText(lastHfr.value) },
  { label: t(`${K}.bestHfr`), value: hfrText(run.value.best) },
]);

const resultValues = computed(() => {
  const { before, change, seconds } = result.value;
  return [
    { label: t(`${K}.before`), value: before ?? '–' },
    { label: t(`${K}.change`), value: change === null ? '–' : change > 0 ? `+${change}` : change },
    { label: t(`${K}.duration`), value: seconds === null ? '–' : clock(seconds) },
  ];
});

function clock(seconds) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')} min`;
}
</script>
