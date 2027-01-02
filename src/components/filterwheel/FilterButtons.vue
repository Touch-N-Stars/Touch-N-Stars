<template>
  <!-- Every filter one tap away; the marked one is in the light path -->
  <div class="flex flex-col gap-2">
    <div
      v-if="filters.length"
      class="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2"
      role="group"
      :aria-label="$t('components.filterwheel.title')"
    >
      <button
        v-for="filter in filters"
        :key="filter.Id"
        type="button"
        class="min-h-touch rounded-control border px-2 py-1 text-sm font-semibold break-words disabled:opacity-60"
        :class="
          filter.Id === selectedId
            ? 'border-accent bg-accent/15 text-content'
            : 'border-line-strong bg-surface-2 text-content hover:bg-surface-3'
        "
        :aria-pressed="filter.Id === selectedId"
        :aria-busy="filter.Id === wantedId"
        :disabled="wantedId !== null"
        @click="select(filter.Id)"
      >
        <span class="flex items-center justify-center gap-1.5">
          <Spinner v-if="filter.Id === wantedId" size="sm" />
          <CheckIcon v-else-if="filter.Id === selectedId" class="h-4 w-4 shrink-0 text-accent" />
          {{ filter.Name }}
        </span>
      </button>
    </div>
    <p v-else class="text-sm text-content-muted">
      {{ $t('components.filterwheel.nofilteravailable') }}
    </p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { CheckIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';

// A wheel that fails to turn reports it as an event at some point, or never
const GIVE_UP_MS = 30000;

const store = apiStore();
const filters = computed(() => store.filterInfo?.AvailableFilters ?? []);
const selectedId = computed(() => store.filterInfo?.SelectedFilter?.Id ?? null);

const wantedId = ref(null);
let timer = null;
function settle() {
  clearTimeout(timer);
  wantedId.value = null;
}

async function select(id) {
  if (id === selectedId.value) return;
  wantedId.value = id;
  timer = setTimeout(settle, GIVE_UP_MS);
  const response = await apiService.changeFilter(id);
  if (response?.Success === false) {
    settle();
    reportBackendRefusal(response, 'components.backendErrors.filterChange');
  }
}

watch(selectedId, settle);
onBeforeUnmount(() => clearTimeout(timer));
</script>
