<template>
  <!-- What blocks a night before it starts. Location and star map used to surface only as a
       polar alignment that silently never finished; a flip timing that does not fit the mount
       shows only when the telescope hits the tripod. Each item is done once, not every night.
       `folded`: one line that opens on a tap, so it stays in view without pushing the step to do
       now off a phone's screen. -->
  <section
    v-if="openCount > 0"
    class="tns-card border-status-warn/50! flex flex-col gap-3"
    :class="folded ? 'p-0!' : ''"
  >
    <button
      v-if="folded"
      type="button"
      class="flex items-center gap-2 min-h-touch px-3 text-left"
      :aria-expanded="open"
      data-haptic="none"
      @click="open = !open"
    >
      <ExclamationTriangleIcon class="w-5 h-5 shrink-0 text-status-warn" />
      <span class="flex-1 min-w-0 text-sm font-semibold text-content">
        {{ $t('components.simpleMode.setupChecks.title') }}
      </span>
      <span class="text-sm font-semibold text-status-warn tabular-nums">{{ openCount }}</span>
      <ChevronDownIcon
        class="w-4 h-4 shrink-0 text-content-faint transition-transform"
        :class="open ? 'rotate-180' : ''"
      />
    </button>
    <h2 v-else class="tns-section-title">{{ $t('components.simpleMode.setupChecks.title') }}</h2>

    <div v-if="open || !folded" class="flex flex-col gap-3" :class="folded ? 'px-3 pb-3' : ''">
      <div v-if="locationMissing" class="flex flex-col gap-2">
        <p class="text-sm font-semibold text-content">
          {{ $t('components.simpleMode.setupChecks.locationTitle') }}
        </p>
        <p class="text-xs text-content-muted">
          {{ $t('components.simpleMode.setupChecks.locationText') }}
        </p>
        <router-link
          :to="{ path: '/settings', query: { tab: 'connection' } }"
          class="tns-btn-secondary"
        >
          {{ $t('components.simpleMode.setupChecks.locationAction') }}
        </router-link>
      </div>

      <div v-if="databaseMissing" class="flex flex-col gap-2">
        <p class="text-sm font-semibold text-content">
          {{ $t('components.simpleMode.setupChecks.databaseTitle') }}
        </p>
        <p class="text-xs text-content-muted">
          {{ $t('components.simpleMode.setupChecks.databaseText') }}
        </p>
        <router-link
          :to="{ path: '/settings', query: { tab: 'plateSolver' } }"
          class="tns-btn-secondary"
        >
          {{ $t('components.simpleMode.setupChecks.databaseAction') }}
        </router-link>
      </div>

      <SimpleFlipSetup v-if="flipMissing" @chosen="markFlipSetUp" />
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { ChevronDownIcon, ExclamationTriangleIcon } from '@heroicons/vue/24/outline';
import { useSimpleSetupChecks } from '@/composables/useSimpleSetupChecks';
import SimpleFlipSetup from '@/components/simpleMode/SimpleFlipSetup.vue';

defineProps({
  folded: { type: Boolean, default: false },
});

const { locationMissing, databaseMissing, flipMissing, markFlipSetUp } = useSimpleSetupChecks();

const open = ref(false);
const openCount = computed(
  () => [locationMissing.value, databaseMissing.value, flipMissing.value].filter(Boolean).length
);
</script>
