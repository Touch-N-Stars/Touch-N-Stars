<template>
  <Modal
    :show="show"
    :sheet="sheet"
    zIndex="z-modal-raised"
    :maxWidth="sheet ? 'max-w-none' : 'max-w-md'"
    bodyMaxHeight="max-h-[60vh]"
    :title="title"
    @close="emit('close')"
  >
    <template #header>
      <h2 class="text-lg font-bold truncate">{{ title }}</h2>
    </template>
    <template #body>
      <div class="flex flex-col gap-2 w-full">
        <p v-if="ownerName" class="text-sm text-content-muted truncate">
          {{ $t('components.sequence.flow.edit.into', { name: ownerName }) }}
        </p>
        <input
          v-model="search"
          type="text"
          inputmode="search"
          class="tns-input"
          :placeholder="$t('components.sequence.addTypeButton.searchPlaceholder')"
          :aria-label="$t('components.sequence.addTypeButton.searchPlaceholder')"
        />
        <div v-if="loading" class="flex justify-center py-6 text-content-muted">
          <Spinner />
        </div>
        <p
          v-else-if="!Object.keys(grouped).length"
          class="py-4 text-center text-sm text-content-faint"
        >
          {{ $t('components.sequence.addTypeButton.noResults') }}
        </p>
        <div v-else class="flex flex-col">
          <template v-for="(group, category) in grouped" :key="category">
            <button
              type="button"
              class="min-h-touch flex items-center gap-2 px-2 text-left text-xs font-semibold uppercase tracking-wide text-content-muted hover:bg-surface-2 rounded-control"
              :aria-expanded="isExpanded(category)"
              @click="toggleCategory(category)"
            >
              <ChevronRightIcon
                class="w-4 h-4 shrink-0 transition-transform"
                :class="isExpanded(category) ? 'rotate-90' : ''"
                aria-hidden="true"
              />
              <span class="flex-1 truncate">{{ category }}</span>
              <span class="font-normal text-content-faint">{{ group.length }}</span>
            </button>
            <template v-if="isExpanded(category)">
              <button
                v-for="type in group"
                :key="type.FullTypeName"
                type="button"
                class="min-h-touch flex items-center gap-2 pl-8 pr-2 text-left text-sm text-content hover:bg-surface-2 rounded-control"
                @click="emit('pick', type)"
              >
                <span class="flex-1 min-w-0 truncate">{{ type.Name }}</span>
                <span
                  v-if="mode === 'item' && !ITEM_COMPONENTS[type.FullTypeName]"
                  class="shrink-0 text-[10px] text-content-faint"
                >
                  {{ $t('components.sequence.items.generic') }}
                </span>
              </button>
            </template>
          </template>
        </div>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { filterTypes, groupTypes } from '@/utils/sequenceTypes';
import Modal from '@/components/helpers/Modal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { ITEM_COMPONENTS } from '../items/index.js';

const props = defineProps({
  show: { type: Boolean, default: false },
  // 'item', 'trigger', 'global' (a global trigger) or 'condition'.
  mode: { type: String, default: 'item' },
  ownerName: { type: String, default: '' },
  sheet: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'pick']);

const { t } = useI18n();
const store = useSequenceV2Store();
const search = ref('');
const loading = ref(false);
const expanded = ref(new Set());

const title = computed(() => t(`components.sequence.flow.edit.add.${props.mode}`));

// A global trigger is picked from the trigger types.
const listMode = computed(() => (props.mode === 'global' ? 'trigger' : props.mode));
const types = computed(
  () =>
    ({
      item: store.availableItems,
      trigger: store.availableTriggers,
      condition: store.availableConditions,
    })[listMode.value] ?? []
);
const grouped = computed(() => groupTypes(filterTypes(types.value, search.value)));

// A search opens every category it matches; a single category is always open.
function isExpanded(category) {
  if (search.value.trim()) return true;
  if (Object.keys(grouped.value).length === 1) return true;
  return expanded.value.has(category);
}

function toggleCategory(category) {
  const next = new Set(expanded.value);
  if (next.has(category)) next.delete(category);
  else next.add(category);
  expanded.value = next;
}

watch(
  () => props.show,
  async (show) => {
    if (!show) return;
    search.value = '';
    expanded.value = new Set();
    loading.value = true;
    if (listMode.value === 'item') await store.fetchAvailableItems();
    if (listMode.value === 'trigger') await store.fetchAvailableTriggers();
    if (listMode.value === 'condition') await store.fetchAvailableConditions();
    loading.value = false;
  }
);
</script>
