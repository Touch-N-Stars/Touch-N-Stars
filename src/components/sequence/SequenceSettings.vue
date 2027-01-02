<template>
  <div class="space-y-6">
    <!-- Layout of the sequence tab: simple cards, the read-only flow or the full tree -->
    <div class="flex flex-col gap-2 sm:gap-3">
      <h3 class="tns-section-title">
        {{ $t('components.sequence.simple.viewMode') }}
      </h3>
      <p class="text-content-muted text-sm">
        {{ $t('components.sequence.simple.viewModeHint') }}
      </p>
      <SequenceViewSwitch />
    </div>

    <!-- Auto-lock the sequence controls on start -->
    <div class="flex flex-col gap-2 sm:gap-3">
      <h3 class="tns-section-title">
        {{ $t('components.settings.sequenceAutoLock.title') }}
      </h3>
      <div class="flex items-center justify-between">
        <p class="text-content-muted text-sm mr-4">
          {{ $t('components.settings.sequenceAutoLock.description') }}
        </p>
        <ToggleButton
          :statusValue="sequenceStore.autoLockControlsOnStart"
          @update:statusValue="sequenceStore.setAutoLockControlsOnStart($event)"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { useSequenceStore } from '@/store/sequenceStore';
import ToggleButton from '@/components/helpers/toggleButton.vue';
import SequenceViewSwitch from './SequenceViewSwitch.vue';

const sequenceStore = useSequenceStore();
</script>
