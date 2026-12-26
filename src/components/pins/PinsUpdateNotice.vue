<template>
  <!-- On the start pages: PINS is updated apart from the app, which many do not expect -->
  <section
    v-if="store.isPINS && updatesAnnounced && !sequenceStore.sequenceRunning"
    class="tns-card flex flex-col gap-1 border-accent/40! py-2!"
    data-testid="pins-update-notice"
  >
    <p class="text-sm font-semibold text-content">{{ $t('updates.pinsNoticeTitle') }}</p>
    <p class="text-xs text-content-muted">
      {{ $t('updates.pinsNotice', { count: availableUpdatePackages.length }) }}
    </p>
    <div class="flex justify-end gap-2">
      <button type="button" class="tns-btn-ghost" @click="dismissUpdates">
        {{ $t('updates.later') }}
      </button>
      <router-link to="/settings?tab=upgrade" class="tns-btn-secondary w-auto!">
        {{ $t('updates.show') }}
      </router-link>
    </div>
  </section>
</template>

<script setup>
import { apiStore } from '@/store/store';
import { useSequenceStore } from '@/store/sequenceStore';
import {
  availableUpdatePackages,
  dismissUpdates,
  updatesAnnounced,
} from '@/components/pins/composables/usePinsUpdates';

const store = apiStore();
const sequenceStore = useSequenceStore();
</script>
