<template>
  <section v-if="state" class="tns-card flex flex-col gap-3" data-testid="flat-cover">
    <div class="flex items-center gap-3">
      <Spinner v-if="cover.pending.value" size="sm" class="text-accent" />
      <span v-else :class="['tns-dot', DOTS[state]]" />
      <p class="text-lg font-semibold text-content" role="status">{{ $t(text) }}</p>
    </div>
    <p v-if="showPosition && position !== null" class="text-sm text-content-muted">
      {{ $t('components.flat.settings.currentPosition') }} {{ formatAngle(position) }}
    </p>
    <p
      v-if="cover.unanswered.value"
      class="text-sm text-status-warn"
      role="status"
      data-testid="flat-cover-unanswered"
    >
      {{ $t('components.flat.cover.unanswered') }}
    </p>
    <div class="flex flex-wrap gap-2">
      <button
        v-for="(action, index) in actions"
        :key="action"
        type="button"
        :class="[index === 0 ? 'tns-btn-primary' : 'tns-btn-secondary', 'w-auto! min-w-32 flex-1']"
        :disabled="Boolean(cover.pending.value)"
        @click="cover.move(action)"
      >
        {{ $t(`components.flat.cover.${action}`) }}
      </button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useFlatCover } from '@/composables/useFlatCover';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { coverActions, coverState } from '@/utils/flatPanel';
import { formatAngle } from '@/utils/rotatorState';

const DOTS = {
  open: 'bg-status-ok',
  closed: 'bg-content-faint',
  between: 'bg-status-warn',
  unknown: 'bg-status-warn',
  error: 'bg-status-danger',
};
const PENDING_TEXTS = {
  open: 'components.flat.cover.opening',
  close: 'components.flat.cover.closing',
};

const store = apiStore();
const cover = useFlatCover();

const state = computed(() => coverState(store.flatdeviceInfo));
const actions = computed(() => coverActions(store.flatdeviceInfo));
const text = computed(
  () => PENDING_TEXTS[cover.pending.value] ?? `components.flat.cover.state.${state.value}`
);

// Only the covers of Wanderer say at which angle they stand
const showPosition = computed(() => store.flatdeviceInfo.Name?.includes('Wanderer') ?? false);
const position = ref(null);
watch(
  [showPosition, () => store.flatdeviceInfo.CoverState],
  async () => {
    if (!showPosition.value) return;
    const response = await apiService.flatdeviceGetCurrentPosition();
    position.value =
      response?.Success && Number.isFinite(response.Response) ? response.Response : null;
  },
  { immediate: true }
);
</script>
