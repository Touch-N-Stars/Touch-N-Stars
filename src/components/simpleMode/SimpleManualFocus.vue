<template>
  <!-- Rough focusing with a motor focuser, below the running test pictures. Stop keeps its place
       in the middle, so a late tap on it can never drive the focuser. -->
  <div class="flex flex-col gap-1" data-testid="manual-focus">
    <p class="text-xs text-content-muted truncate">
      {{ $t('components.simpleMode.manualFocus.position') }}
      <span class="font-semibold text-content tabular-nums">{{ position ?? '–' }}</span>
    </p>
    <div class="grid grid-cols-5 gap-1">
      <template v-for="button in buttons" :key="button.key">
        <button
          v-if="button.key === 'stop'"
          type="button"
          class="tns-btn-danger px-0! flex-col gap-0! text-[11px]!"
          :disabled="!moving || stopping"
          :aria-label="$t('components.simpleMode.manualFocus.stop')"
          :title="$t('components.simpleMode.manualFocus.stop')"
          @click="$emit('stop')"
        >
          <Spinner v-if="stopping" size="sm" />
          <StopIcon v-else class="w-5 h-5" />
          {{ $t('components.simpleMode.manualFocus.halt') }}
        </button>
        <button
          v-else
          type="button"
          class="tns-btn-secondary px-0! flex-col gap-0!"
          :disabled="moving || ending"
          :aria-label="
            $t(`components.simpleMode.manualFocus.${button.key}`, { steps: button.size })
          "
          :title="$t(`components.simpleMode.manualFocus.${button.key}`, { steps: button.size })"
          @click="$emit('move', button.offset)"
        >
          <span class="flex items-center text-[11px] leading-tight">
            <component :is="button.icon" class="w-3 h-3 min-[380px]:w-4 min-[380px]:h-4 shrink-0" />
            {{
              $t(
                button.size === steps.big
                  ? 'components.simpleMode.manualFocus.coarse'
                  : 'components.simpleMode.manualFocus.fine'
              )
            }}
          </span>
          <span class="text-[11px] leading-tight tabular-nums">
            {{ button.offset < 0 ? '−' : '+' }}{{ button.size }}
          </span>
        </button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import {
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@heroicons/vue/24/outline';
import { StopIcon } from '@heroicons/vue/24/solid';
import Spinner from '@/components/helpers/Spinner.vue';
import { useKeepAwakeWhile } from '@/composables/useKeepAwake';

const props = defineProps({
  position: { type: Number, default: null },
  /** { small, big } of manualFocusSteps() */
  steps: { type: Object, required: true },
  ending: { type: Boolean, default: false },
  moving: { type: Boolean, default: false },
  stopping: { type: Boolean, default: false },
});
defineEmits(['move', 'stop']);

// The controls are only shown while somebody focuses
useKeepAwakeWhile(true);

const buttons = computed(() => {
  const { small, big } = props.steps;
  return [
    { key: 'inBig', size: big, offset: -big, icon: ChevronDoubleLeftIcon },
    { key: 'inSmall', size: small, offset: -small, icon: ChevronLeftIcon },
    { key: 'stop' },
    { key: 'outSmall', size: small, offset: small, icon: ChevronRightIcon },
    { key: 'outBig', size: big, offset: big, icon: ChevronDoubleRightIcon },
  ];
});
</script>
