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
        <TypePickerList
          v-else
          :types="types"
          :mode="mode"
          :search="search"
          @pick="emit('pick', $event)"
        />
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { typeListMode } from '@/utils/sequenceTypes';
import Modal from '@/components/helpers/Modal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import TypePickerList from '../TypePickerList.vue';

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
  }
);
</script>
