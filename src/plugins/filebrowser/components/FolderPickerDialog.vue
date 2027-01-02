<template>
  <Modal :show="show" max-width="max-w-lg" @close="$emit('close')">
    <template #header>
      <h2 class="text-lg font-bold">
        {{
          move
            ? $t('plugins.filebrowser.transfer.moveTitle')
            : $t('plugins.filebrowser.transfer.copyTitle')
        }}
      </h2>
    </template>
    <template #body>
      <div class="flex w-full flex-col gap-3">
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="tns-btn-secondary w-auto! shrink-0"
            :disabled="!parent || isLoading"
            :aria-label="$t('plugins.filebrowser.goUp')"
            @click="open(parent)"
          >
            <ArrowUpIcon class="h-5 w-5" />
          </button>
          <p class="min-w-0 flex-1 text-sm break-all text-content-muted">{{ folder }}</p>
        </div>
        <div class="h-64 overflow-y-auto rounded-control border border-line scrollbar-thin">
          <div v-if="isLoading" class="flex h-full items-center justify-center">
            <Spinner />
          </div>
          <p v-else-if="error" class="p-4 text-sm text-status-danger">{{ error }}</p>
          <p v-else-if="!folders.length" class="p-4 text-sm text-content-faint">
            {{ $t('plugins.filebrowser.transfer.noFolders') }}
          </p>
          <button
            v-for="item in isLoading ? [] : folders"
            :key="item.path"
            type="button"
            class="flex min-h-touch w-full items-center gap-3 border-b border-line px-3 text-left text-sm text-content hover:bg-surface-2"
            @click="open(item.path)"
          >
            <FolderIcon class="h-5 w-5 shrink-0 text-status-warn" />
            <span class="truncate">{{ item.name }}</span>
          </button>
        </div>
        <button
          type="button"
          class="tns-btn-primary"
          :disabled="!canTake"
          @click="$emit('choose', folder)"
        >
          {{
            move
              ? $t('plugins.filebrowser.transfer.moveHere')
              : $t('plugins.filebrowser.transfer.copyHere')
          }}
        </button>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowUpIcon, FolderIcon } from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import apiService from '@/services/apiService';
import { sortEntries } from '../composables/useFilebrowserList';

const props = defineProps({
  show: { type: Boolean, default: false },
  move: { type: Boolean, default: false },
  // Where the files are, and where it opens
  from: { type: String, default: '' },
  // What is to be copied or moved: a folder cannot go into itself
  paths: { type: Array, default: () => [] },
});

defineEmits(['close', 'choose']);

const { t } = useI18n();

const folder = ref('');
const parent = ref('');
const folders = ref([]);
const isLoading = ref(false);
const error = ref('');

const canTake = computed(
  () => !isLoading.value && !error.value && !(props.move && folder.value === props.from)
);

let latest = 0;
async function open(path) {
  const own = ++latest;
  isLoading.value = true;
  error.value = '';
  try {
    const answer = await apiService.browseFilesystem(path);
    if (own !== latest) return;
    if (!answer?.success) throw new Error(answer?.error);
    folder.value = answer.currentPath;
    parent.value = answer.parentPath ?? '';
    folders.value = sortEntries(answer.directories ?? []).filter(
      (item) => !props.paths.includes(item.path)
    );
  } catch (failure) {
    if (own === latest) error.value = failure.message || t('plugins.filebrowser.loadError');
  } finally {
    if (own === latest) isLoading.value = false;
  }
}

watch(
  () => props.show,
  (isShown) => {
    if (isShown) open(props.from);
  }
);
</script>
