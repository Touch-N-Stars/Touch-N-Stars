<template>
  <!-- Where the measurement of the offsets stands, and the way to it -->
  <div v-if="status" class="flex flex-col gap-2" data-testid="filter-offsets-entry">
    <p v-if="text" class="text-sm break-words" :class="text.class" role="status">
      {{ text.message }}
    </p>
    <router-link to="/filterwheel/offsets" class="tns-btn-secondary">
      <Spinner v-if="status.State === 'Running'" size="sm" />
      {{ $t(`components.filterwheel.offsets.${ACTIONS[status.State] ?? 'measure'}`) }}
    </router-link>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import Spinner from '@/components/helpers/Spinner.vue';

const ACTIONS = { Running: 'show', PendingResult: 'review' };

const props = defineProps({
  // Answer of the plugin, null while it is not known or the plugin is too old
  status: { type: Object, default: null },
});

const { t } = useI18n();
const text = computed(() => {
  const say = (key, values) => t(`components.filterwheel.offsets.${key}`, values);
  const { status } = props;
  if (status.State === 'Running') {
    return {
      class: 'text-content',
      message: say('running', {
        filter: status.CurrentFilterName,
        current: status.CurrentFilterIndex,
        total: status.TotalFilters,
        loop: status.CurrentLoop,
        loops: status.TotalLoops,
      }),
    };
  }
  if (status.State === 'PendingResult') {
    return { class: 'text-status-warn', message: say('pending') };
  }
  if (status.State === 'Error') {
    return { class: 'text-status-danger', message: say('failed', { reason: status.Error }) };
  }
  return { class: 'text-content-muted', message: say('hint') };
});
</script>
