<template>
  <!-- Follows its own width: beside each other on a phone held sideways -->
  <div class="@container w-full" data-testid="centering-run">
    <div class="grid gap-3 @lg:grid-cols-2 @lg:items-start @lg:gap-5">
      <div class="flex min-w-0 flex-col gap-3">
        <p v-if="targetName" class="truncate text-sm text-content-muted">{{ targetName }}</p>

        <div v-if="phase === 'running'">
          <p class="font-semibold text-content">{{ stepText }}</p>
          <!-- min-h: the action is missing for moments, the rows below must not move -->
          <p class="min-h-5 text-sm tabular-nums text-content-muted" data-testid="centering-action">
            {{ actionText }}
          </p>
        </div>
        <div
          v-else-if="phase === 'done' || phase === 'solved'"
          class="rounded-card bg-status-ok/10 px-3 py-2 font-semibold text-status-ok"
        >
          {{ phase === 'done' ? t('components.slewAndCenter.centeredTitle') : t(`${K}.solved`) }}
        </div>
        <p
          v-else-if="phase === 'cancelled'"
          class="rounded-card border border-line bg-surface-2 px-3 py-2 text-sm text-content"
        >
          {{ t(`${K}.cancelled`) }}
        </p>
        <div v-else class="rounded-card bg-status-warn/10 px-3 py-2 text-status-warn">
          <p class="font-semibold">{{ t(`${K}.failed`) }}</p>
          <p class="text-sm">
            {{ last && !last.solved ? t(`${K}.notSolvedHint`) : t(`${K}.endedEarly`) }}
          </p>
        </div>

        <dl class="grid grid-cols-3 gap-2">
          <div v-for="{ label, value, mark } in values" :key="label">
            <dt class="tns-label">{{ label }}</dt>
            <dd class="flex items-center gap-1.5 font-semibold tabular-nums text-content">
              <!-- The line across the bars -->
              <span v-if="mark" class="h-4 w-0.5 bg-content" aria-hidden="true"></span>
              {{ value }}
            </dd>
          </div>
        </dl>

        <slot />
      </div>

      <p
        v-if="!attempts.length"
        class="flex min-h-20 items-center justify-center rounded-card border border-dashed border-line-strong p-4 text-center text-sm text-content-muted"
      >
        {{ phase === 'running' ? t(`${K}.firstAttempt`) : t(`${K}.noAttempts`) }}
      </p>
      <ol v-else class="flex flex-col gap-2">
        <li v-for="row in rows" :key="row.number" class="flex items-center gap-2 text-sm">
          <span class="w-5 shrink-0 text-right tabular-nums text-content-faint">
            {{ row.number }}
          </span>
          <template v-if="row.length !== null">
            <span class="relative h-3 flex-1 rounded-full bg-surface-3" aria-hidden="true">
              <span
                class="absolute inset-y-0 left-0 rounded-full"
                :class="row.within ? 'bg-status-ok' : 'bg-status-warn'"
                :style="{ width: `${row.length * 100}%` }"
              ></span>
              <!-- How far off it may be -->
              <span
                class="absolute -inset-y-1 w-0.5 bg-content"
                :style="{ left: `${toleranceAt * 100}%` }"
              ></span>
            </span>
            <span
              class="w-20 shrink-0 text-right font-semibold tabular-nums"
              :class="row.within ? 'text-status-ok' : 'text-content'"
            >
              {{ row.text }}
            </span>
          </template>
          <span v-else :class="row.solved ? 'text-content' : 'text-status-warn'">
            {{ row.text }}
          </span>
        </li>
      </ol>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useCurrentActivity } from '@/composables/useActivity';
import { apiStore } from '@/store/store';
import { barLength, formatDistance } from '@/utils/centeringRun';

// As useCenteringRun() gives them
const props = defineProps({
  attempts: { type: Array, required: true },
  tolerance: { type: Number, required: true },
  phase: { type: String, required: true },
  step: { type: String, required: true },
  status: { type: String, default: '' },
  targetName: { type: String, default: '' },
});

const K = 'components.slewAndCenter.run';
// The newest ones: a target behind a tree may take many
const MAX_ROWS = 5;

const { t } = useI18n();
const store = apiStore();
const activity = useCurrentActivity();

const last = computed(() => props.attempts.slice(-1)[0] ?? null);

const stepText = computed(() =>
  props.step === 'check'
    ? t(`${K}.steps.check`, { number: props.attempts.length + 1 })
    : t(`${K}.steps.${props.step}`)
);

// PINS says what it does with a countdown, a stock N.I.N.A. only in its window
const actionText = computed(() => (store.isPINS ? (activity.value?.text ?? '') : props.status));

const lastDistance = computed(
  () => props.attempts.filter((attempt) => attempt.distance !== null).slice(-1)[0]?.distance ?? null
);
const lastAngle = computed(
  () => props.attempts.filter((attempt) => attempt.angle !== null).slice(-1)[0]?.angle ?? null
);
const values = computed(() => [
  {
    label: t(`${K}.distance`),
    value: lastDistance.value === null ? '–' : formatDistance(lastDistance.value),
  },
  {
    label: t(`${K}.allowed`),
    value: formatDistance(props.tolerance),
    mark: lastDistance.value !== null,
  },
  { label: t(`${K}.angle`), value: lastAngle.value === null ? '–' : `${lastAngle.value}°` },
]);

const scale = computed(() => ({
  tolerance: props.tolerance,
  largest: Math.max(...props.attempts.map((attempt) => attempt.distance ?? 0)),
}));
const toleranceAt = computed(() => barLength(props.tolerance, scale.value));

const rows = computed(() =>
  props.attempts
    .map(({ solved, distance }, index) => ({
      number: index + 1,
      solved,
      length: distance === null ? null : barLength(distance, scale.value),
      within: distance !== null && distance <= props.tolerance,
      text:
        distance !== null
          ? formatDistance(distance)
          : t(solved ? `${K}.positionKnown` : `${K}.notSolved`),
    }))
    .slice(-MAX_ROWS)
);
</script>
