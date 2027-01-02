<template>
  <p v-if="!results.length" class="py-4 text-center text-sm text-content-faint">
    {{ $t('components.sequence.addTypeButton.noResults') }}
  </p>

  <!-- Searching: one ranked list, the group shown on each row -->
  <div v-else-if="searching" class="flex flex-col">
    <TypePickerRow
      v-for="type in results"
      :key="type.FullTypeName"
      :type="type"
      :note="groupName(type)"
      :generic="isGeneric(type)"
      @click="pick(type)"
    />
  </div>

  <div v-else class="flex flex-col gap-3">
    <!-- What fits here and what was used last, in view without a tap -->
    <section v-for="group in quickGroups" :key="group.key">
      <h3 class="tns-label mb-1">{{ $t(`components.sequence.addTypeButton.${group.key}`) }}</h3>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <button
          v-for="type in group.types"
          :key="type.FullTypeName"
          type="button"
          class="min-h-touch flex items-center gap-2 px-2.5 py-1.5 rounded-control border border-line bg-surface-2 hover:bg-surface-3 text-left text-sm leading-snug text-content"
          @click="pick(type)"
        >
          <TypeIcon :type="type.FullTypeName" />
          <span class="min-w-0 line-clamp-3 wrap-break-word">{{ type.Name }}</span>
        </button>
      </div>
    </section>

    <!-- Everything, by task -->
    <div class="flex flex-col border-t border-line pt-1">
      <section v-for="group in groups" :key="group.key" class="scroll-mt-14">
        <button
          type="button"
          class="min-h-touch flex items-center gap-3 w-full px-2 py-1 text-left rounded-control hover:bg-surface-2"
          :aria-expanded="isOpen(group)"
          @click="toggle(group, $event)"
        >
          <component
            :is="GROUP_ICONS[group.key]"
            class="w-5 h-5 shrink-0 text-accent"
            aria-hidden="true"
          />
          <span class="flex-1 min-w-0">
            <span class="block text-sm font-semibold text-content truncate">{{
              $t(`components.sequence.addTypeButton.groups.${group.key}`)
            }}</span>
            <!-- What is inside, so that nobody has to open a group to find out -->
            <span v-if="!isOpen(group)" class="block text-xs text-content-faint truncate">{{
              group.types.map((type) => type.Name).join(', ')
            }}</span>
          </span>
          <span class="text-xs text-content-faint">{{ group.types.length }}</span>
          <ChevronRightIcon
            class="w-4 h-4 shrink-0 text-content-muted transition-transform"
            :class="{ 'rotate-90': isOpen(group) }"
            aria-hidden="true"
          />
        </button>
        <div v-if="isOpen(group)" class="ml-4 mb-2 pl-2 border-l border-line">
          <template v-for="(type, idx) in group.types" :key="type.FullTypeName">
            <p
              v-if="group.key === 'plugins' && type.Category !== group.types[idx - 1]?.Category"
              class="tns-label px-2 pt-2"
            >
              {{ type.Category }}
            </p>
            <TypePickerRow :type="type" :generic="isGeneric(type)" @click="pick(type)" />
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
// The type list of the add picker: ranked search results while a search is typed, otherwise the
// types that fit the place, the recently used ones and all types by task. Remembers a pick as
// recently used before handing it on.
import { computed, nextTick, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowsPointingInIcon,
  CameraIcon,
  ChevronRightIcon,
  ClockIcon,
  CpuChipIcon,
  PuzzlePieceIcon,
  QueueListIcon,
  SunIcon,
} from '@heroicons/vue/24/outline';
import {
  filterTypes,
  groupTypes,
  quickTypeGroups,
  readRecentTypeNames,
  rememberRecentType,
  typeGroup,
} from '@/utils/sequenceTypes';
import FocusIcon from '@/components/icons/FocusIcon.vue';
import MountIcon from '@/components/icons/MountIcon.vue';
import { ITEM_COMPONENTS } from './items/index.js';
import TypeIcon from './TypeIcon.vue';
import TypePickerRow from './TypePickerRow.vue';

const props = defineProps({
  types: { type: Array, default: () => [] },
  // 'item', 'trigger', 'global' (a global trigger) or 'condition'.
  mode: { type: String, default: 'item' },
  // Where the insert lands, see insertPlace().
  place: { type: String, default: 'target' },
  search: { type: String, default: '' },
});

const emit = defineEmits(['pick']);
const { t, locale } = useI18n();

const GROUP_ICONS = {
  camera: CameraIcon,
  mount: MountIcon,
  focus: FocusIcon,
  guiding: ArrowsPointingInIcon,
  wait: ClockIcon,
  flats: SunIcon,
  devices: CpuChipIcon,
  flow: QueueListIcon,
  plugins: PuzzlePieceIcon,
  all: QueueListIcon,
};

// Read once per opening: the list is mounted with its picker.
const recentNames = readRecentTypeNames(props.mode);

const searching = computed(() => !!props.search.trim());
const results = computed(() => filterTypes(props.types, props.search, locale.value));
const quickGroups = computed(() =>
  quickTypeGroups(props.types, props.mode, recentNames, props.place)
);
const groups = computed(() => groupTypes(props.types));

const expanded = ref(new Set());

function isOpen(group) {
  // A single group has nothing to choose from.
  return groups.value.length === 1 || expanded.value.has(group.key);
}

async function toggle(group, event) {
  const section = event.currentTarget.parentElement;
  const next = new Set(expanded.value);
  const opening = !next.delete(group.key);
  if (opening) next.add(group.key);
  expanded.value = next;
  if (!opening) return;
  // A group at the lower edge would open out of sight.
  await nextTick();
  section.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function groupName(type) {
  const group = typeGroup(type);
  if (group === 'plugins') return type.Category ?? '';
  // Conditions have no groups worth a name.
  return groups.value.length === 1 ? '' : t(`components.sequence.addTypeButton.groups.${group}`);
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
