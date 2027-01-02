<template>
  <!-- A fixed height: with one that follows the list, the search field would jump while typing -->
  <Modal
    :show="show"
    :sheet="sheet"
    zIndex="z-modal-raised"
    :maxWidth="sheet ? 'max-w-none' : 'max-w-2xl'"
    bodyMaxHeight="h-[70vh]"
    :title="title"
    @close="emit('close')"
  >
    <template #header>
      <div class="min-w-0">
        <h2 class="text-lg font-bold truncate">{{ title }}</h2>
        <p v-if="ownerName" class="text-sm text-content-muted truncate">
          {{ $t('components.sequence.flow.edit.into', { name: ownerName }) }}
        </p>
      </div>
    </template>
    <template #body>
      <div class="w-full" data-testid="type-picker">
        <!-- Stays in view above the list: a search is the way out of a long scroll -->
        <div class="sticky top-0 z-10 bg-surface-1 pb-2">
          <input
            v-model="search"
            type="text"
            inputmode="search"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            class="tns-input"
            :placeholder="$t('components.sequence.addTypeButton.searchPlaceholder')"
            :aria-label="$t('components.sequence.addTypeButton.searchPlaceholder')"
          />
        </div>
        <div v-if="loading" class="flex justify-center py-6 text-content-muted">
          <Spinner />
        </div>
        <TypePickerList
          v-else
          :types="types"
          :mode="mode"
          :place="place"
          :search="search"
          @pick="emit('pick', $event)"
        />
      </div>
    </template>
  </Modal>
</template>

<script setup>
// The dialog to pick what an insert adds, the same in the full editor and in the flow view.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { typeListMode } from '@/utils/sequenceTypes';
import Modal from '@/components/helpers/Modal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import TypePickerList from './TypePickerList.vue';

const props = defineProps({
  show: { type: Boolean, default: false },
  // 'item', 'trigger', 'global' (a global trigger) or 'condition'.
  mode: { type: String, default: 'item' },
  ownerName: { type: String, default: '' },
  // Where the insert lands, see insertPlace().
  place: { type: String, default: 'target' },
});

const emit = defineEmits(['close', 'pick']);

const { t } = useI18n();
const store = useSequenceV2Store();
const search = ref('');
const loading = ref(false);

// A phone, upright or sideways, needs the whole width; the sheet also has the slimmer frame.
const sheetQuery = window.matchMedia('(max-width: 767px), (max-height: 480px)');
const sheet = ref(sheetQuery.matches);
const onSheetChange = (event) => (sheet.value = event.matches);
sheetQuery.addEventListener('change', onSheetChange);
onBeforeUnmount(() => sheetQuery.removeEventListener('change', onSheetChange));

const title = computed(() => t(`components.sequence.flow.edit.add.${props.mode}`));

const listMode = computed(() => typeListMode(props.mode));
const types = computed(
  () =>
    ({
      item: store.availableItems,
      trigger: store.availableTriggers,
      condition: store.availableConditions,
    })[listMode.value] ?? []
);
watch(
  () => props.show,
  async (show) => {
    if (!show) return;
    search.value = '';
    loading.value = true;
    if (listMode.value === 'item') await store.fetchAvailableItems();
    if (listMode.value === 'trigger') await store.fetchAvailableTriggers();
    if (listMode.value === 'condition') await store.fetchAvailableConditions();
    loading.value = false;
  },
  { immediate: true }
);
</script>
