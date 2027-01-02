<template>
  <!-- Mount or focuser, moved by hand while the picture stays in view -->
  <div
    class="shrink-0 border-line bg-surface-1 text-left overflow-y-auto scrollbar-thin"
    :class="aside ? 'w-49 border-r p-2' : 'border-t px-3 py-2'"
    data-testid="capture-device-panel"
  >
    <div v-if="device === 'mount'" :class="{ 'mx-auto max-w-md': !aside }">
      <MoveAxis compact :stacked="aside" />
      <p v-if="aside || !isShort" class="pt-2 text-center text-xs text-content-muted">
        {{ $t('components.camera.capture.moveHint') }}
      </p>
    </div>

    <div
      v-else
      class="mx-auto flex max-w-2xl gap-2"
      :class="isLandscape ? 'items-center' : 'flex-col'"
    >
      <p class="flex shrink-0 items-baseline justify-center gap-1.5 text-sm text-content-muted">
        <span v-if="!isNarrow">{{ $t('components.focuser.current_position') }}</span>
        <span
          class="text-xl font-bold tabular-nums text-accent"
          data-testid="capture-focus-position"
        >
          {{ store.focuserInfo.Position }}
        </span>
      </p>
      <ButtonsFastChangePositon class="min-w-0 flex-1" />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useWindowSize } from '@vueuse/core';
import MoveAxis from '@/components/mount/moveAxis.vue';
import ButtonsFastChangePositon from '@/components/focuser/ButtonsFastChangePositon.vue';
import { useOrientation } from '@/composables/useOrientation';
import { apiStore } from '@/store/store';

defineProps({
  // 'mount' or 'focuser'
  device: { type: String, required: true },
  // Beside the picture instead of below it
  aside: { type: Boolean, default: false },
});

const store = apiStore();
const { isLandscape } = useOrientation();
// The smallest phones: every line and word less leaves more of the picture
const { width, height } = useWindowSize();
const isShort = computed(() => height.value < 640);
const isNarrow = computed(() => isLandscape.value && width.value < 700);
</script>
