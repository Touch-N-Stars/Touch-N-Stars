<template>
  <div class="mx-auto flex max-w-md flex-col gap-3 p-2 md:max-w-3xl">
    <OverviewBack
      :title="$t('components.filterwheel.offsets.title')"
      :overview="$t('components.filterwheel.title')"
      data-testid="filter-offsets-back"
      @click="$router.push('/filterwheel')"
    />

    <p v-if="unavailable" class="tns-card text-sm text-content-muted">
      {{ $t('components.filterwheel.offsets.unavailable') }}
    </p>

    <template v-else-if="status?.State === 'Running'">
      <section class="tns-card flex flex-col gap-3" data-testid="filter-offsets-running">
        <p class="text-sm text-content" role="status">
          {{
            $t('components.filterwheel.offsets.running', {
              filter: status.CurrentFilterName,
              current: status.CurrentFilterIndex,
              total: status.TotalFilters,
              loop: status.CurrentLoop,
              loops: status.TotalLoops,
            })
          }}
        </p>
        <div class="h-2 overflow-hidden rounded-full bg-surface-3">
          <div
            class="h-full rounded-full bg-accent transition-all"
            :style="{ width: `${measurementPercent(status)}%` }"
          />
        </div>
      </section>
      <MeasurementBoard
        v-if="status.Measurements?.length"
        :measurements="status.Measurements"
        :totalLoops="status.TotalLoops"
      />
      <div class="tns-action-bar bg-ground!">
        <button
          type="button"
          class="tns-btn-danger"
          data-testid="filter-offsets-stop"
          @click="askStop"
        >
          {{ $t('plugins.filterOffset.stop') }}
        </button>
      </div>
    </template>

    <OffsetResult
      v-else-if="status?.State === 'PendingResult' && result"
      :filters="filters"
      :status="status"
      :result="result"
      :busy="busy"
      @apply="apply"
      @discard="discard"
    />

    <template v-else-if="status && status.State !== 'PendingResult'">
      <p class="text-sm text-content-muted">{{ $t('components.filterwheel.offsets.hint') }}</p>
      <template v-if="status.State === 'Error'">
        <p class="tns-card text-sm break-words text-status-danger">
          {{ $t('components.filterwheel.offsets.failed', { reason: status.Error }) }}
        </p>
        <!-- What the failed run measured before it ended -->
        <MeasurementBoard
          v-if="status.Measurements?.length"
          :measurements="status.Measurements"
          :totalLoops="status.TotalLoops"
        />
      </template>
      <OffsetSetup :filters="filters" :busy="busy" @start="start" />
    </template>

    <Spinner v-else class="mx-auto my-8 text-accent" size="lg" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import MeasurementBoard from '@/components/filterwheel/offsets/MeasurementBoard.vue';
import OffsetResult from '@/components/filterwheel/offsets/OffsetResult.vue';
import OffsetSetup from '@/components/filterwheel/offsets/OffsetSetup.vue';
import OverviewBack from '@/components/helpers/OverviewBack.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useFilterOffsets } from '@/composables/useFilterOffsets';
import { useAutofocusStore } from '@/store/autofocusStore';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { filterEntries } from '@/utils/filterList';
import { measurementPercent } from '@/utils/filterOffsets';

const { t } = useI18n();
const store = apiStore();
const toastStore = useToastStore();
const { status, unavailable, result, busy, start, stop, apply, discard } = useFilterOffsets();

const filters = computed(() =>
  filterEntries(store.profileInfo?.FilterWheelSettings?.FilterWheelFilters).map(
    ({ filter }) => filter
  )
);

// The window of every single autofocus would cover the measurement it belongs to
const autofocusStore = useAutofocusStore();
onMounted(() => autofocusStore.inlineViews++);
onBeforeUnmount(() => autofocusStore.inlineViews--);

// A run can take the better part of an hour, and stopping it throws everything away
async function askStop() {
  const confirmed = await toastStore.showConfirmation(
    t('plugins.filterOffset.confirmStopTitle'),
    t('plugins.filterOffset.confirmStopMessage'),
    t('plugins.filterOffset.stop'),
    t('common.cancel')
  );
  if (confirmed) await stop();
}
</script>
