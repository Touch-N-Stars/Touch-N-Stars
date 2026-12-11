<template>
  <div class="flex flex-col">
    <p v-if="!hasResults" :class="['text-center text-content-faint', sizes.empty]">
      {{ $t('components.sequence.addTypeButton.noResults') }}
    </p>

    <!-- Searching: one ranked list, the category shown on each row -->
    <template v-else-if="searching">
      <button
        v-for="type in results"
        :key="type.FullTypeName"
        type="button"
        :class="[rowClass, sizes.flatRow]"
        @click="pick(type)"
      >
        <span class="flex-1 min-w-0">
          <span class="block truncate">{{ type.Name }}</span>
          <span v-if="type.Description" :class="descriptionClass">{{ type.Description }}</span>
        </span>
        <span class="shrink-0 flex flex-col items-end gap-0.5 text-[10px] text-content-faint">
          <span class="max-w-24 truncate">{{ type.Category ?? OTHER_CATEGORY }}</span>
          <span v-if="isGeneric(type)">{{ $t('components.sequence.items.generic') }}</span>
        </span>
      </button>
    </template>

    <template v-else>
      <!-- Recently used and recommended types, always open -->
      <template v-for="group in quickGroups" :key="group.key">
        <div :class="[headerClass, sizes.quickHeader]">
          <ClockIcon v-if="group.key === 'recent'" :class="sizes.icon" aria-hidden="true" />
          <StarIcon v-else :class="sizes.icon" aria-hidden="true" />
          <span class="flex-1 truncate">
            {{ $t(`components.sequence.addTypeButton.${group.key}`) }}
          </span>
        </div>
        <button
          v-for="type in group.types"
          :key="`${group.key}-${type.FullTypeName}`"
          type="button"
          :class="[rowClass, sizes.row]"
          @click="pick(type)"
        >
          <span class="flex-1 min-w-0">
            <span class="block truncate">{{ type.Name }}</span>
            <span v-if="type.Description" :class="descriptionClass">{{ type.Description }}</span>
          </span>
          <span v-if="isGeneric(type)" class="shrink-0 text-[10px] text-content-faint">
            {{ $t('components.sequence.items.generic') }}
          </span>
        </button>
      </template>

      <div v-if="quickGroups.length" class="my-1 border-t border-line" />

      <!-- All types by category -->
      <template v-for="(group, category) in grouped" :key="category">
        <button
          type="button"
          :class="[headerClass, sizes.categoryHeader, 'hover:bg-surface-2 rounded-control']"
          :aria-expanded="isExpanded(category)"
          @click="toggleCategory(category)"
        >
          <ChevronRightIcon
            :class="[sizes.icon, 'transition-transform', isExpanded(category) ? 'rotate-90' : '']"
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
            :class="[rowClass, sizes.row]"
            @click="pick(type)"
          >
            <span class="flex-1 min-w-0">
              <span class="block truncate">{{ type.Name }}</span>
              <span v-if="type.Description" :class="descriptionClass">{{ type.Description }}</span>
            </span>
            <span v-if="isGeneric(type)" class="shrink-0 text-[10px] text-content-faint">
              {{ $t('components.sequence.items.generic') }}
            </span>
          </button>
        </template>
      </template>
    </template>
  </div>
</template>

<script setup>
// The type list of an add picker: ranked search results while a search is typed, otherwise the
// recently used and recommended types above all types grouped by category. Remembers a pick
// as recently used before handing it on.
import { computed, ref } from 'vue';
import { ChevronRightIcon, ClockIcon, StarIcon } from '@heroicons/vue/24/outline';
import {
  OTHER_CATEGORY,
  filterTypes,
  groupTypes,
  quickTypeGroups,
  readRecentTypeNames,
  rememberRecentType,
} from '@/utils/sequenceTypes';
import { ITEM_COMPONENTS } from './items/index.js';

const props = defineProps({
  types: { type: Array, default: () => [] },
  // 'item', 'trigger', 'global' (a global trigger) or 'condition'.
  mode: { type: String, default: 'item' },
  search: { type: String, default: '' },
  // Dense rows for the full editor's dropdown; the flow view's picker keeps touch height.
  compact: { type: Boolean, default: false },
});

const emit = defineEmits(['pick']);

const SIZES = {
  compact: {
    row: 'pl-7 pr-3 py-1.5 text-xs',
    flatRow: 'px-3 py-1.5 text-xs',
    quickHeader: 'px-3 py-1.5 text-xs',
    categoryHeader: 'px-3 py-1.5 text-xs',
    icon: 'w-3 h-3 shrink-0',
    empty: 'px-3 py-3 text-xs',
  },
  touch: {
    row: 'min-h-touch pl-8 pr-2 py-1 text-sm',
    flatRow: 'min-h-touch px-2 py-1 text-sm',
    quickHeader: 'min-h-touch px-2 text-xs',
    categoryHeader: 'min-h-touch px-2 text-xs',
    icon: 'w-4 h-4 shrink-0',
    empty: 'py-4 text-sm',
  },
};

const sizes = computed(() => (props.compact ? SIZES.compact : SIZES.touch));
const rowClass =
  'flex items-center gap-2 w-full text-left text-content hover:bg-surface-2 rounded-control';
const headerClass =
  'flex items-center gap-2 w-full text-left font-semibold uppercase tracking-wide text-content-muted';
const descriptionClass = computed(() => [
  'block text-content-faint whitespace-normal',
  props.compact ? 'text-[10px] line-clamp-1' : 'text-xs line-clamp-2',
]);

// Read once per opening: the list is mounted with its picker.
const recentNames = readRecentTypeNames(props.mode);

const searching = computed(() => !!props.search.trim());
const results = computed(() => filterTypes(props.types, props.search));
const quickGroups = computed(() => quickTypeGroups(props.types, props.mode, recentNames));
const grouped = computed(() => groupTypes(props.types));
const hasResults = computed(() => results.value.length > 0);

const expanded = ref(new Set());

// A single category is always open.
function isExpanded(category) {
  return Object.keys(grouped.value).length === 1 || expanded.value.has(category);
}

function toggleCategory(category) {
  const next = new Set(expanded.value);
  if (next.has(category)) next.delete(category);
  else next.add(category);
  expanded.value = next;
}

// Types without a dedicated component (mostly third-party plugin items) can still be added;
// they are edited through GenericItem and marked as such in the list.
function isGeneric(type) {
  return props.mode === 'item' && !ITEM_COMPONENTS[type.FullTypeName];
}

function pick(type) {
  rememberRecentType(props.mode, type.FullTypeName);
  emit('pick', type);
}
</script>
