<template>
  <div class="flex flex-col gap-3">
    <!-- Without the base filter every offset is 0, which would look like a real result -->
    <p v-if="result.BaseFilterUnmeasured" class="tns-card text-sm text-status-danger">
      {{ $t('plugins.filterOffset.baseFilterUnmeasured') }}
    </p>

    <section class="tns-card flex flex-col gap-3">
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b border-line-strong text-xs text-content-muted">
            <th class="pb-2 pr-2 text-left font-medium">{{ $t('plugins.filterOffset.filter') }}</th>
            <th class="px-2 pb-2 text-right font-medium">
              {{ $t('plugins.filterOffset.currentOffsets') }}
            </th>
            <th class="pb-2 pl-2 text-right font-medium">
              {{ $t('plugins.filterOffset.newOffsets') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in table" :key="row.Position" class="border-b border-line last:border-0">
            <td class="py-2 pr-2 text-content break-words">
              <span class="mr-1 text-content-faint tabular-nums">{{ row.Position + 1 }}</span>
              {{ row.Name }}
              <span v-if="!row.measured" class="block text-xs text-content-muted">
                {{ $t('plugins.filterOffset.notMeasured') }}
              </span>
            </td>
            <td class="px-2 py-2 text-right text-content-muted tabular-nums">
              {{ formatOffset(row.before) }}
            </td>
            <td
              class="py-2 pl-2 text-right font-semibold tabular-nums"
              :class="row.measured ? 'text-status-ok' : 'text-content-muted'"
            >
              {{ formatOffset(row.FocusOffset) }}
            </td>
          </tr>
        </tbody>
      </table>
      <label class="tns-field-row text-sm text-content">
        {{ $t('plugins.filterOffset.newAutoFocusFilter') }}
        <select v-model="reference" class="tns-select w-40!">
          <option :value="null">{{ $t('plugins.filterOffset.none') }}</option>
          <!-- Also those that were not measured: keeping one of them is fine -->
          <option v-for="filter in filters" :key="filter.Position" :value="filter.Position">
            {{ filter.Name }}
          </option>
        </select>
      </label>
    </section>

    <!-- The offsets are handed in, so its last column shows the same numbers as the table above -->
    <MeasurementBoard
      v-if="status.Measurements?.length"
      :measurements="status.Measurements"
      :details="result.Details ?? []"
      :offsets="table"
      :totalLoops="status.TotalLoops"
      :temperatureDrift="result.TemperatureDrift ?? 0"
    />

    <div class="tns-action-bar grid grid-cols-2 gap-3 bg-ground!">
      <button
        type="button"
        class="tns-btn-secondary"
        :disabled="busy"
        data-testid="filter-offsets-discard"
        @click="$emit('discard')"
      >
        {{ $t('plugins.filterOffset.abort') }}
      </button>
      <!-- Offsets that are all 0 would wipe out the real ones -->
      <button
        type="button"
        class="tns-btn-primary"
        :disabled="busy || result.BaseFilterUnmeasured"
        data-testid="filter-offsets-apply"
        @click="$emit('apply', reference)"
      >
        {{ $t('plugins.filterOffset.accept') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { formatOffset } from '@/utils/filterList';
import { offsetTable } from '@/utils/filterOffsets';
import MeasurementBoard from './MeasurementBoard.vue';

const props = defineProps({
  // Of the profile, in the order of the wheel
  filters: { type: Array, required: true },
  status: { type: Object, required: true },
  result: { type: Object, required: true },
  busy: { type: Boolean, default: false },
});
defineEmits(['apply', 'discard']);

const reference = ref(props.result.SuggestedDefaultFilterPosition ?? null);
const table = computed(() => offsetTable(props.filters, props.result, reference.value));
</script>
