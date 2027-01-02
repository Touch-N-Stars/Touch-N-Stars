<template>
  <section class="tns-card" data-testid="rotator-status">
    <div class="flex items-center gap-3">
      <div class="min-w-0 flex-1">
        <p class="tns-label">{{ $t('components.rotator.currentPosition') }}</p>
        <p class="text-3xl font-semibold tabular-nums text-content" data-testid="rotator-position">
          {{ formatAngle(store.rotatorInfo.MechanicalPosition) ?? '–' }}
        </p>
      </div>
      <p class="flex items-center gap-2 text-sm text-content-muted" role="status">
        <Spinner v-if="move.busy.value" size="sm" class="text-accent" />
        {{
          move.busy.value ? $t('components.rotator.moving') : $t('components.rotator.stationary')
        }}
      </p>
    </div>
    <p v-if="framingStore.hasSolvedRotation" class="mt-1 text-sm text-content-muted">
      {{ $t('components.rotator.solvedPositionAngle') }}
      {{ formatAngle(framingStore.solvedRotationAngle) }}
    </p>
    <button
      v-if="move.busy.value"
      type="button"
      class="tns-btn-danger bg-status-danger! text-ground! mt-3"
      data-testid="rotator-stop"
      @click="move.stop()"
    >
      <StopCircleIcon class="h-6 w-6 shrink-0" />
      {{ $t('components.rotator.stop') }}
    </button>
  </section>
</template>

<script setup>
import { StopCircleIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import { useFramingStore } from '@/store/framingStore';
import { apiStore } from '@/store/store';
import { formatAngle } from '@/utils/rotatorState';

// useRotatorMove()
defineProps({ move: { type: Object, required: true } });

const store = apiStore();
// Sky angle of the last plate solve: another reference frame than the mechanical position
const framingStore = useFramingStore();
</script>
