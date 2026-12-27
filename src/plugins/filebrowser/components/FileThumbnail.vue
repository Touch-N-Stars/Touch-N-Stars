<template>
  <img
    v-if="source"
    :src="source"
    alt=""
    loading="lazy"
    decoding="async"
    class="h-11 w-14 shrink-0 rounded bg-surface-3 object-cover"
    @error="hasFailed = true"
  />
  <span v-else class="flex shrink-0 justify-center" :class="{ 'w-14': storageStore.offersFiles }">
    <DocumentIcon class="h-5 w-5 text-content-faint" />
  </span>
</template>

<script setup>
import { computed, ref } from 'vue';
import { DocumentIcon } from '@heroicons/vue/24/outline';
import { thumbnailUrl } from '@/services/rig/fileCommands';
import { useStorageStore } from '@/store/storageStore';
import { getFileExtension } from '../composables/useFilebrowserList';

// Others cannot be read without decoding all of them, see "Files" in the contract.
const EXTENSIONS = ['fit', 'fits', 'fts', 'xisf'];

const props = defineProps({
  file: { type: Object, required: true },
});

const storageStore = useStorageStore();
const hasFailed = ref(false);

const source = computed(() => {
  if (hasFailed.value || !storageStore.offersFiles) return null;
  return EXTENSIONS.includes(getFileExtension(props.file.name)) ? thumbnailUrl(props.file) : null;
});
</script>
