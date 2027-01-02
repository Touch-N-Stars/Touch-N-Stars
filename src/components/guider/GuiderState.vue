<template>
  <!-- The state of PHD2 and of every other guider that N.I.N.A. drives, with its error -->
  <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1" data-testid="guider-state">
    <p class="flex items-center gap-2 text-base font-bold" :class="TONE_TEXT[tone]">
      <span class="tns-dot h-2.5! w-2.5!" :class="TONE_BG[tone]"></span>
      {{ label }}
    </p>
    <!-- N.I.N.A. keeps the last error after a stop, which would read as current -->
    <template v-if="state === 'Guiding' && Number.isFinite(rms?.Total?.Arcseconds)">
      <span class="text-2xl font-bold tabular-nums text-content" data-testid="guider-rms">
        {{ arcseconds(rms.Total) }}
      </span>
      <span class="text-sm tabular-nums text-content-muted">
        RA {{ arcseconds(rms.RA) }} · Dec {{ arcseconds(rms.Dec) }}
      </span>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { stateTone, textOr, TONE_BG, TONE_TEXT } from '@/utils/nativeGuider';

const { t, te } = useI18n();
const store = apiStore();

const state = computed(() => store.guiderInfo.State);
const rms = computed(() => store.guiderInfo.RMSError);
const tone = computed(() => stateTone(state.value));
const label = computed(() =>
  state.value
    ? textOr({ t, te }, `components.guider.native.states.${state.value}`, state.value)
    : t('components.guider.status.unknown')
);
const arcseconds = (axis) =>
  Number.isFinite(axis?.Arcseconds) ? `${axis.Arcseconds.toFixed(2)}″` : '–';
</script>
