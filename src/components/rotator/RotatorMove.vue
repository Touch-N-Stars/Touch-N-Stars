<template>
  <section class="tns-card flex flex-col gap-3">
    <div class="grid grid-cols-4 gap-2">
      <button
        v-for="step in STEPS"
        :key="step"
        type="button"
        class="tns-btn-secondary px-1! tabular-nums"
        :disabled="!canStep(step)"
        @click="moveBy(step)"
      >
        {{ step > 0 ? '+' : '−' }}{{ Math.abs(step) }}°
      </button>
    </div>
    <div class="flex items-end gap-2">
      <NumberInputPicker
        v-model="target"
        class="min-w-0 flex-1"
        :label="$t('components.rotator.target')"
        labelKey="components.rotator.target"
        :min="0"
        :max="360"
        :step="0.1"
        :decimalPlaces="1"
        :useDefaultSentinel="false"
        labelPosition="top"
        wrapperClass="w-full"
        inputId="rotator-target"
      />
      <button
        type="button"
        class="tns-btn-primary w-auto!"
        :disabled="move.busy.value || !Number.isFinite(target)"
        data-testid="rotator-move"
        @click="move.moveTo(target)"
      >
        {{ $t('components.rotator.move') }}
      </button>
    </div>
    <p v-if="adjusted" class="text-sm text-status-warn" data-testid="rotator-adjusted">
      {{ $t('components.rotator.adjusted', { angle: adjusted }) }}
    </p>
    <p v-if="range" class="text-xs text-content-muted">
      {{
        $t('components.rotator.range', { from: formatAngle(range.from), to: formatAngle(range.to) })
      }}
    </p>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import { apiStore } from '@/store/store';
import {
  allowedRange,
  formatAngle,
  isAdjusted,
  mechanicalTarget,
  normalizeAngle,
} from '@/utils/rotatorState';

// useRotatorMove()
const props = defineProps({ move: { type: Object, required: true } });

const STEPS = [-10, -1, 1, 10];

const store = apiStore();
const position = computed(() => store.rotatorInfo.MechanicalPosition);
const settings = computed(() => store.profileInfo?.RotatorSettings);
const range = computed(() => allowedRange(settings.value));

const rounded = (angle) => Math.round(normalizeAngle(angle) * 10) / 10;
const target = ref(Number.isFinite(position.value) ? rounded(position.value) : 0);

const adjusted = computed(() =>
  Number.isFinite(target.value) && isAdjusted(target.value, settings.value)
    ? formatAngle(mechanicalTarget(target.value, settings.value))
    : null
);

// A small step that leaves the range would turn into a half or quarter turn
const canStep = (step) =>
  !props.move.busy.value &&
  Number.isFinite(position.value) &&
  !isAdjusted(position.value + step, settings.value);

function moveBy(step) {
  target.value = rounded(position.value + step);
  props.move.moveTo(position.value + step);
}

// The first reading can come in after the page
watch(position, (now, before) => {
  if (!Number.isFinite(before) && Number.isFinite(now)) target.value = rounded(now);
});
</script>
