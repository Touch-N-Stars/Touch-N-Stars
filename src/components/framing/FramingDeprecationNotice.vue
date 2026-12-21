<template>
  <div
    v-if="visible"
    role="status"
    data-testid="framing-deprecation"
    class="flex items-start gap-2 rounded-lg border border-status-warn/50 bg-surface-1/95 p-3 short:p-2 text-content shadow-lg backdrop-blur-sm"
  >
    <ExclamationTriangleIcon class="mt-0.5 size-5 shrink-0 text-status-warn max-[359px]:hidden" />
    <div class="grid min-w-0 flex-1 gap-2 short:flex short:items-center">
      <p class="min-w-0 flex-1 text-xs leading-snug md:text-sm short:text-xs!">
        {{ $t('components.framing.deprecated') }}
      </p>
      <button
        type="button"
        class="tns-btn-secondary w-auto! shrink-0 justify-self-start"
        @click="openFramingTarget"
      >
        {{ $t('components.celestiaAtlas.open') }}
      </button>
    </div>
    <button
      type="button"
      class="tns-btn-ghost -mr-2 -mt-2 min-w-touch shrink-0 px-2!"
      :aria-label="$t('common.close')"
      @click="visible = false"
    >
      <XMarkIcon class="size-5" />
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { ExclamationTriangleIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useSkyAtlas } from '@/composables/useSkyAtlas';

const { openFramingTarget } = useSkyAtlas();
// Comes back with every visit: the page is going away and there is nothing to configure.
const visible = ref(true);
</script>
