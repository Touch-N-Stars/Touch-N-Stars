<template>
  <!-- What is set once and rarely looked at again -->
  <section class="tns-card py-1!" data-testid="flat-extras">
    <button
      type="button"
      class="flex min-h-touch w-full items-center gap-3 text-left"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="min-w-0 flex-1">
        <span class="tns-section-title block">{{ $t('components.flatassistant.extras') }}</span>
        <span v-if="summary" class="block truncate text-xs text-content-muted">{{ summary }}</span>
      </span>
      <ChevronDownIcon
        class="h-5 w-5 shrink-0 text-content-muted transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </button>
    <div v-if="open" class="flex flex-col gap-3 pb-3 pt-1">
      <SlewToZenith v-if="store.mountInfo?.Connected" class="p-0!" />
      <div v-if="setup.light === 'panel'" class="tns-field-row min-h-touch">
        <span class="text-sm text-content">{{ $t('components.flatassistant.keep_closed') }}</span>
        <toggleButton
          v-model:statusValue="setup.keepClosed"
          :label="$t('components.flatassistant.keep_closed')"
        />
      </div>
      <setTargetName v-if="nameSupported" />
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import toggleButton from '@/components/helpers/toggleButton.vue';
import setTargetName from './setTargetName.vue';
import SlewToZenith from './SlewToZenith.vue';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';

// useFlatSetup()
defineProps({ setup: { type: Object, required: true } });

const store = apiStore();
const settingsStore = useSettingsStore();
const open = ref(false);

const nameSupported = computed(
  () => store.isPINS || store.checkVersionNewerOrEqual(store.currentTnsPluginVersion, '1.3.1.0')
);
const summary = computed(() =>
  nameSupported.value && settingsStore.flats.targetNameEnabled ? settingsStore.flats.targetName : ''
);
</script>
