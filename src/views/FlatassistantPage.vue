<template>
  <div
    class="@container mx-auto flex max-w-md flex-col gap-3 p-2 md:max-w-5xl"
    data-testid="flat-assistant"
  >
    <h1 class="text-center text-xl font-bold short:hidden">
      {{ $t('components.flatassistant.title') }}
    </h1>

    <DeviceNotConnected
      v-if="!store.cameraInfo.Connected && !flatsStore.isRunning"
      messageKey="components.camera.connect"
      device="camera"
    />

    <FlatRun v-if="showRun" :setup="setup" :rows="rows" />
    <div v-else class="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @2xl:items-start">
      <div class="flex min-w-0 flex-col gap-3">
        <FlatLight :setup="setup" />
        <FlatFilters :setup="setup" />
      </div>
      <div class="flex min-w-0 flex-col gap-3">
        <FlatValues :setup="setup" />
        <FlatExtras :setup="setup" />
      </div>
    </div>

    <!-- Last in the column, so it stays in reach above the status bar -->
    <div
      v-if="flatsStore.isRunning || showRun || store.cameraInfo.Connected"
      class="tns-action-bar w-full bg-ground!"
    >
      <button v-if="flatsStore.isRunning" type="button" class="tns-btn-danger" @click="stop">
        {{ $t('components.flatassistant.stop') }}
      </button>
      <template v-else>
        <p
          v-if="setup.blocker && (!showRun || unfinished.length)"
          class="pb-2 text-xs text-status-warn"
        >
          {{ setup.blocker }}
        </p>
        <div v-if="showRun" class="flex gap-2">
          <button
            type="button"
            :class="unfinished.length ? 'tns-btn-secondary' : 'tns-btn-primary'"
            @click="flatsStore.lastRunOutcome = null"
          >
            {{ $t('components.flatassistant.newRun') }}
          </button>
          <button
            v-if="unfinished.length"
            type="button"
            class="tns-btn-primary"
            :disabled="startDisabled"
            @click="setup.start(unfinished)"
          >
            {{ $t('components.flatassistant.repeat') }}
          </button>
        </div>
        <button
          v-else
          type="button"
          class="tns-btn-primary"
          :disabled="startDisabled"
          @click="setup.start()"
        >
          {{ $t('components.flatassistant.start', { count: setup.total }, setup.total) }}
        </button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, watch } from 'vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import FlatExtras from '@/components/flatassistant/FlatExtras.vue';
import FlatFilters from '@/components/flatassistant/FlatFilters.vue';
import FlatLight from '@/components/flatassistant/FlatLight.vue';
import FlatRun from '@/components/flatassistant/FlatRun.vue';
import FlatValues from '@/components/flatassistant/FlatValues.vue';
import { useFlatSetup } from '@/composables/useFlatSetup';
import { useFlatassistantStore } from '@/store/flatassistantStore';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { flatRunRows, unfinishedFilterIds } from '@/utils/flatAssistant';

const flatsStore = useFlatassistantStore();
const settingsStore = useSettingsStore();
const store = apiStore();
const setup = useFlatSetup();

// The result stays until "New flats"
const showRun = computed(() => flatsStore.isRunning || flatsStore.lastRunOutcome !== null);
const rows = computed(() =>
  flatRunRows(
    flatsStore.status,
    flatsStore.appRun && {
      ...flatsStore.appRun,
      results: flatsStore.filterResults,
      currentId: flatsStore.currentFilterId,
    }
  )
);
// Only what this rig can still take: the wheel may have changed since the run
const unfinished = computed(() =>
  unfinishedFilterIds(rows.value).filter((id) =>
    setup.filters.length ? setup.filters.some((filter) => filter.Id === id) : id === null
  )
);
const startDisabled = computed(
  () => Boolean(setup.blocker) || setup.starting || !store.cameraInfo.Connected
);

// Never disabled: a second tap is better than a stop that did not get through
async function stop() {
  await flatsStore.stopWorkflow();
}

onMounted(() => flatsStore.detectServerWorkflow());

let saveDebounce;
watch(
  () => settingsStore.flats,
  () => {
    clearTimeout(saveDebounce);
    saveDebounce = setTimeout(() => settingsStore.saveFlatsSettings(), 600);
  },
  { deep: true }
);
</script>
