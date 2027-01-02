<template>
  <!-- Read from the tripod with both hands at the knobs -->
  <section class="flex flex-col gap-3 short:gap-1.5" data-testid="tppa-readout">
    <div class="text-center">
      <p
        class="whitespace-nowrap text-6xl font-bold tabular-nums @max-[22rem]:text-5xl short:text-5xl short:leading-none @3xl:text-8xl"
        :class="good ? 'text-status-ok' : 'text-content'"
      >
        {{ readoutValue(measurement.totalDeg) }}
      </p>
      <p
        class="min-h-6 font-medium"
        :class="trouble ? 'text-status-warn' : good ? 'text-status-ok' : 'text-content-muted'"
      >
        {{ underTotal }}
      </p>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <div
        v-for="axis in axes"
        :key="axis.id"
        class="tns-card flex items-center gap-2 p-3 @max-[24rem]:px-2 short:px-2 short:py-1.5 @3xl:flex-col @3xl:p-5 @3xl:text-center"
      >
        <component
          :is="axis.icon"
          class="size-9 shrink-0 @3xl:size-24"
          :class="axis.good ? 'text-status-ok' : 'text-accent'"
          aria-hidden="true"
        />
        <div class="min-w-0">
          <p class="tns-label">{{ axis.label }}</p>
          <p
            class="whitespace-nowrap text-2xl font-bold tabular-nums text-content @max-[22rem]:text-xl @3xl:text-4xl"
          >
            {{ axis.value }}
          </p>
          <p class="text-content @max-[24rem]:text-sm @3xl:text-2xl">{{ axis.direction }}</p>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CheckIcon,
} from '@heroicons/vue/24/solid';
import { useTppaStore } from '@/store/tppaStore';
import { correction, isGoodError, readoutValue } from '@/utils/tppaReadout';
import { AXIS_GOOD_DEG } from '@/utils/tppaRun';

const { t } = useI18n();
const tppaStore = useTppaStore();

const ICONS = {
  up: ArrowUpIcon,
  down: ArrowDownIcon,
  left: ArrowLeftIcon,
  right: ArrowRightIcon,
};

const measurement = computed(() => tppaStore.measurement);
const good = computed(() => isGoodError(measurement.value.totalDeg));

// Turning a knob while the picture is taken smears it: say so, the numbers stay the old ones
const trouble = computed(() => Boolean(tppaStore.run?.retrying));
const underTotal = computed(() => {
  if (trouble.value) return t('components.tppa.notSolved');
  if (good.value) return t('components.tppa.goodEnough');
  return t('components.tppa.totalSince', { value: readoutValue(tppaStore.startDeg) });
});

const axes = computed(() => {
  const { azimuthDeg, altitudeDeg } = measurement.value;
  const turn = correction(measurement.value, tppaStore.isSouthernHemisphere);
  const axis = (id, degrees, arrow, words) => {
    const fits = good.value || Math.abs(degrees) < AXIS_GOOD_DEG;
    return {
      id,
      label: t(`components.tppa.${id}`),
      value: readoutValue(degrees),
      good: fits,
      icon: fits ? CheckIcon : ICONS[arrow],
      direction: t(`components.tppa.turn.${fits ? 'fits' : words}`),
    };
  };
  return [
    axis('altitude', altitudeDeg, turn.altitude, turn.altitude),
    axis('azimuth', azimuthDeg, turn.azimuth, turn.azimuthLabel),
  ];
});
</script>
