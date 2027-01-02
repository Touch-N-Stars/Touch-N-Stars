<template>
  <section class="tns-card flex flex-col gap-3" data-testid="flat-filters">
    <template v-if="setup.filters.length">
      <h2 class="tns-section-title">{{ $t('components.flatassistant.filters') }}</h2>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="filter in setup.filters"
          :key="filter.Id"
          type="button"
          :aria-pressed="setup.selectedIds.includes(filter.Id)"
          class="flex min-h-touch min-w-touch max-w-full items-center justify-center gap-1.5 rounded-control border px-3 text-sm font-medium transition-colors"
          :class="
            setup.selectedIds.includes(filter.Id)
              ? 'border-accent bg-accent/10 text-content'
              : 'border-line-strong bg-surface-2 text-content-muted'
          "
          @click="setup.toggleFilter(filter.Id)"
        >
          <CheckIcon
            v-if="setup.selectedIds.includes(filter.Id)"
            class="h-4 w-4 shrink-0 text-accent"
          />
          <span class="truncate">{{ filter.Name }}</span>
        </button>
      </div>
      <p v-if="!setup.several" class="text-xs text-content-muted">
        {{ $t('components.flatassistant.oneFilterOnly') }}
      </p>
    </template>

    <div class="grid grid-cols-2 items-end gap-3">
      <NumberInputPicker
        v-model="setup.count"
        :label="$t(countKey)"
        :labelKey="countKey"
        :min="1"
        :max="999"
        :step="1"
        :decimalPlaces="0"
        inputId="flat-count"
        labelPosition="top"
        wrapperClass="w-full"
      />
      <NumberInputPicker
        v-if="setup.darksAvailable"
        v-model="setup.darkCount"
        :label="$t('components.flatassistant.darkFlats')"
        labelKey="components.flatassistant.darkFlats"
        :min="0"
        :max="999"
        :step="1"
        :decimalPlaces="0"
        inputId="flat-dark-count"
        labelPosition="top"
        wrapperClass="w-full"
        @change="setup.saveDarkCount"
      />
    </div>
    <p v-if="setup.countsDiffer" class="text-xs text-content-muted">
      {{ $t('components.flatassistant.countsDiffer') }}
    </p>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { CheckIcon } from '@heroicons/vue/24/outline';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';

// useFlatSetup()
const { setup } = defineProps({ setup: { type: Object, required: true } });

const countKey = computed(() =>
  setup.filters.length
    ? 'components.simpleMode.steps.flats.count'
    : 'components.simpleMode.steps.flats.countNoWheel'
);
</script>
