<template>
  <div class="flex flex-col gap-3" data-testid="tppa-measuring">
    <div
      class="tns-card flex flex-col items-center gap-4 border p-4 text-center short:flex-row short:py-3 short:gap-6 short:text-left"
      :class="{ 'border-2 border-status-warn!': view === 'stop' }"
    >
      <TppaPoints :current="point" class="short:max-w-52 short:shrink-0" />
      <div class="w-full min-w-0">
        <p class="text-sm text-content-muted">{{ pointText }}</p>
        <p
          class="font-bold"
          :class="view === 'stop' ? 'text-3xl text-status-warn' : 'text-2xl text-content'"
          data-testid="tppa-step"
        >
          {{ title }}
        </p>

        <template v-if="view === 'turn' || view === 'stop'">
          <p
            class="mt-1 whitespace-nowrap text-5xl font-bold tabular-nums text-content short:text-4xl"
          >
            {{ degrees(run.turned) }}
            <span class="text-2xl font-semibold text-content-muted">
              / {{ degrees(run.turnTarget) }}
            </span>
          </p>
        </template>

        <div
          class="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3"
          :class="{ invisible: bar === null }"
        >
          <div
            class="h-full rounded-full transition-[width] duration-300"
            :class="view === 'stop' ? 'bg-status-warn' : 'bg-accent'"
            :style="{ width: `${(bar ?? 0) * 100}%` }"
          ></div>
        </div>
        <!-- min-h: it comes and goes, nothing below may move -->
        <p
          v-if="view === 'turn' && blind"
          class="mt-2 min-h-5 text-sm short:mt-1 text-content-muted"
          data-testid="tppa-picture"
        >
          {{ run.step === 'turnAxis' ? '' : stepText }}
        </p>
      </div>
    </div>

    <button
      v-if="canMove"
      type="button"
      class="tns-btn-secondary min-h-touch short:hidden"
      @click="$emit('mount')"
    >
      {{ t('components.tppa.manual.moveMount') }}
    </button>
    <p class="px-1 text-sm text-content-muted">{{ hint }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import TppaPoints from '@/components/tppa/TppaPoints.vue';
import { apiStore } from '@/store/store';
import { useTppaStore } from '@/store/tppaStore';

const props = defineProps({
  manual: { type: Boolean, default: false },
  // The app slews to the start before TPPA knows anything
  movingToStart: { type: Boolean, default: false },
  // Offer the direction buttons of the mount
  canMove: { type: Boolean, default: false },
});
defineEmits(['mount']);

const { t, locale } = useI18n();
const tppaStore = useTppaStore();
const run = computed(() => tppaStore.run ?? { point: null, step: null, turned: null });
// Without a mount TPPA only knows how far it was turned from the pictures
const blind = computed(() => !apiStore().mountInfo?.Connected);

const point = computed(() => (props.movingToStart ? 1 : (run.value.point ?? 0)));
const pointText = computed(() =>
  point.value ? t('components.tppa.point', { number: point.value }) : t('components.tppa.measuring')
);

const view = computed(() => {
  if (run.value.step === 'turnedEnough') return 'stop';
  return run.value.turned === null ? 'step' : 'turn';
});
const stepText = computed(() => {
  // N.I.N.A. says nothing while it slews to the start itself
  const step = props.movingToStart ? 'slewInitial' : run.value.step;
  return t(`components.tppa.status.${step ?? (props.manual ? 'capturing' : 'slewInitial')}`);
});
const title = computed(() => {
  if (tppaStore.isPause) return t('components.tppa.paused');
  if (view.value === 'stop') return t('components.tppa.manual.stop');
  if (view.value === 'turn') return t('components.tppa.manual.turn');
  return stepText.value;
});
const bar = computed(() => (props.movingToStart ? null : (run.value.progress ?? null)));

const hint = computed(() => {
  if (!props.manual) return t('components.tppa.dontAdjust');
  if (view.value !== 'turn') return t('components.tppa.manual.holdStill');
  return t(blind.value ? 'components.tppa.manual.turnBlind' : 'components.tppa.manual.turnHint');
});

const degrees = (value) =>
  `${(value ?? 0).toLocaleString(locale.value === 'cn' ? 'zh' : locale.value, {
    maximumFractionDigits: 1,
  })}°`;
</script>
