<template>
  <!-- The pictures before the newest one, side by side: clouds, trails or a drifting focus show in
       the comparison. A tap opens the picture full size. -->
  <div class="grid grid-cols-3 gap-2" data-testid="overview-thumbnails">
    <button
      v-for="{ index, key, entry } in items"
      :key="key"
      type="button"
      class="flex min-w-0 flex-col overflow-hidden rounded-control border border-line bg-surface-1 text-left"
      :aria-label="[timeOf(entry), captionOf(entry)].filter(Boolean).join(' · ')"
      @click="emit('open', index)"
    >
      <span
        class="flex aspect-3/2 w-full items-center justify-center overflow-hidden text-content-faint"
      >
        <img v-if="urls[key]" :src="urls[key]" alt="" class="h-full w-full object-cover" />
        <PhotoIcon v-else-if="urls[key] === null" class="h-6 w-6" />
        <Spinner v-else size="sm" />
      </span>
      <span class="w-full truncate px-2 py-1 text-xs text-content-muted">
        {{ captionOf(entry) || timeOf(entry) }}
      </span>
    </button>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { PhotoIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useImagetStore } from '@/store/imageStore';
import Spinner from '@/components/helpers/Spinner.vue';
import { fmt } from '@/composables/useImagingQuality';
import { buildTypeIndexMap, historyEntryKey } from '@/utils/imageHistoryUtils';

// Absolute history indices, in the order to show them
const props = defineProps({ indices: { type: Array, required: true } });
const emit = defineEmits(['open']);

const { t } = useI18n();
const store = apiStore();
const imageStore = useImagetStore();

const items = computed(() =>
  props.indices.map((index) => {
    const entry = store.imageHistoryInfo[index];
    return { index, entry, key: historyEntryKey(index, entry) };
  })
);

// Entry key -> object URL (owned by the thumbnail cache of imageStore), null = not available.
// A miss is asked for again when the next picture moves the row on.
const urls = ref({});
watch(
  [() => items.value.map(({ key }) => key).join('|'), () => imageStore.historyPlaces],
  async ([, places], [, placesBefore]) => {
    // The cache has released all of them.
    if (places !== placesBefore) urls.value = {};
    const wanted = items.value;
    urls.value = Object.fromEntries(
      wanted.filter(({ key }) => urls.value[key]).map(({ key }) => [key, urls.value[key]])
    );
    const typeIndex = buildTypeIndexMap(store.imageHistoryInfo);
    await Promise.all(
      wanted
        .filter(({ key }) => !urls.value[key])
        .map(async ({ index, key }) => {
          const { typeIdx, imageType } = typeIndex[index];
          const url = await imageStore.getCachedThumbnail(typeIdx, imageType);
          if (items.value.some((item) => item.key === key)) urls.value[key] = url;
        })
    );
  },
  { immediate: true }
);

const captionOf = (entry) =>
  [entry.Filter, entry.HFR > 0 && t('components.simpleMode.live.hfrValue', { hfr: fmt(entry.HFR) })]
    .filter(Boolean)
    .join(' · ');
const timeOf = (entry) => {
  const at = new Date(entry.Date);
  return isNaN(at) ? '' : at.toLocaleTimeString([], { timeStyle: 'short' });
};
</script>
