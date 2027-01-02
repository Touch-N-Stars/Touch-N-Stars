<template>
  <div class="shrink-0 border-t border-line bg-ground px-2 py-2" data-testid="capture-panel">
    <!-- Some cameras, such as the simulator of N.I.N.A., report one fixed gain -->
    <p
      v-if="setting === 'gain' && capture.gainStops.length < 2"
      class="py-3 text-center text-sm text-content-muted"
      data-testid="capture-gain-fixed"
    >
      {{ $t('components.camera.capture.gainFixed') }}
    </p>

    <template v-else-if="ruler">
      <div class="flex h-12 items-center justify-center gap-2">
        <template v-if="typing">
          <NumberInputPicker
            :key="setting"
            class="w-44"
            wrapperClass="w-full"
            :modelValue="ruler.value"
            :labelKey="ruler.labelKey"
            :min="ruler.min"
            :max="ruler.max"
            :step="ruler.step"
            :useDefaultSentinel="false"
            :inputId="`capture-value-${setting}`"
            @update:modelValue="ruler.set"
          />
          <button
            type="button"
            class="min-h-touch min-w-touch flex items-center justify-center text-accent"
            :aria-label="$t('common.close')"
            @click="typing = false"
          >
            <CheckIcon class="h-6 w-6" />
          </button>
        </template>
        <p
          v-else-if="ruler.fixed"
          class="px-4 text-xl font-semibold leading-none tabular-nums text-accent"
        >
          {{ ruler.text }}
        </p>
        <button
          v-else
          type="button"
          class="flex min-h-touch items-center gap-2 px-4 text-xl font-semibold leading-none tabular-nums text-accent"
          :aria-label="$t('components.camera.capture.typeValue')"
          :title="$t('components.camera.capture.typeValue')"
          data-testid="capture-type-value"
          @click="typing = true"
        >
          {{ ruler.text }}
          <PencilIcon class="h-4 w-4 text-content-muted" />
        </button>
      </div>
      <ValueRuler
        :key="setting"
        :modelValue="ruler.value"
        :stops="ruler.stops"
        :spacing="ruler.spacing"
        :label="$t(ruler.labelKey)"
        @update:modelValue="ruler.set"
      />
    </template>

    <template v-else>
      <div class="flex justify-center-safe gap-2 overflow-x-auto scrollbar-thin py-1">
        <button
          v-for="choice in choices"
          :key="choice.id"
          type="button"
          class="min-h-touch min-w-14 shrink-0 rounded-control px-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed"
          :class="
            choice.active
              ? 'bg-accent-action text-white'
              : 'bg-surface-2 text-content disabled:text-content-faint'
          "
          :aria-pressed="choice.active"
          :disabled="capture.locked || (setting === 'filter' && capture.filterMoving)"
          @click="choice.active || choice.pick()"
        >
          {{ choice.name }}
        </button>
      </div>
      <p v-if="capture.locked" class="text-center text-xs text-content-muted">
        {{ $t('components.camera.capture.locked') }}
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { CheckIcon, PencilIcon } from '@heroicons/vue/24/outline';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import ValueRuler from '@/components/camera/ValueRuler.vue';

const props = defineProps({
  // From useCaptureSettings()
  capture: { type: Object, required: true },
  // 'exposure', 'gain', 'binning' or 'filter'
  setting: { type: String, required: true },
});

const typing = ref(false);
watch(
  () => props.setting,
  () => (typing.value = false)
);

const ruler = computed(() => {
  const { capture } = props;
  if (props.setting === 'exposure') {
    return {
      value: Number(capture.exposure) || 0,
      text: `${capture.exposure} s`,
      set: capture.setExposure,
      stops: capture.exposureStops,
      spacing: 46,
      labelKey: 'components.camera.exposure_time',
      min: 0,
      max: 9999,
      step: 0.1,
    };
  }
  if (props.setting === 'gain') {
    const { gainStops: stops } = capture;
    return {
      value: capture.gain,
      text: String(capture.gain),
      set: capture.setGain,
      stops,
      fixed: capture.gainIsList,
      // Only a list of fixed gains has a number at every stop
      spacing: capture.gainIsList ? 56 : 10,
      labelKey: 'components.camera.gain',
      min: stops[0]?.value ?? 0,
      max: stops.at(-1)?.value ?? 0,
      step: 1,
    };
  }
  return null;
});

const choices = computed(() => {
  const { capture } = props;
  if (props.setting === 'filter') {
    return capture.filters.map(({ Id, Name }) => ({
      id: Id,
      name: Name,
      active: Id === capture.filterId,
      pick: () => capture.setFilter(Id),
    }));
  }
  return capture.binnings.map((name) => ({
    id: name,
    name,
    active: name === capture.binning,
    pick: () => capture.setBinning(name),
  }));
});
</script>
