<template>
  <div class="border-b border-line p-3 flex flex-col gap-2">
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="tns-btn-secondary w-auto! shrink-0 px-3!"
        :disabled="isLoading"
        :title="$t('plugins.filebrowser.jumpToImagePath')"
        :aria-label="$t('plugins.filebrowser.jumpToImagePath')"
        @click="$emit('jump-to-image-path')"
      >
        <PhotoIcon class="h-5 w-5" />
      </button>
      <button
        type="button"
        class="tns-btn-secondary w-auto! shrink-0 px-3!"
        :disabled="!canGoUp || isLoading"
        :title="$t('plugins.filebrowser.goUp')"
        :aria-label="$t('plugins.filebrowser.goUp')"
        @click="$emit('go-up')"
      >
        <ArrowUpIcon class="h-5 w-5" />
      </button>
      <!-- One line; the end of the path is what matters. -->
      <nav ref="path" class="min-w-0 flex-1 overflow-x-auto scrollbar-thin">
        <ol class="flex items-center whitespace-nowrap text-sm">
          <li v-for="(crumb, idx) in breadcrumbs" :key="crumb.path" class="flex items-center">
            <span v-if="idx > 0" class="text-content-faint" aria-hidden="true">/</span>
            <span
              v-if="idx === breadcrumbs.length - 1"
              class="px-2 font-semibold text-content"
              aria-current="page"
            >
              {{ crumb.label }}
            </span>
            <button
              v-else
              type="button"
              class="min-h-touch px-2 text-accent"
              @click="$emit('browse', crumb.path)"
            >
              {{ crumb.label }}
            </button>
          </li>
        </ol>
      </nav>
    </div>

    <div class="flex gap-2">
      <input
        v-model="searchModel"
        type="search"
        class="tns-input min-w-0 flex-1"
        :placeholder="$t('plugins.filebrowser.searchPlaceholder')"
      />
      <button
        type="button"
        class="tns-btn-secondary w-auto! shrink-0 px-3!"
        :disabled="isLoading"
        :title="$t('plugins.filebrowser.refresh')"
        :aria-label="$t('plugins.filebrowser.refresh')"
        @click="$emit('refresh')"
      >
        <ArrowPathIcon class="h-5 w-5" />
      </button>
      <button
        type="button"
        class="tns-btn-secondary w-auto! shrink-0 px-3!"
        :class="{ 'text-accent!': areOptionsOpen }"
        :title="$t('plugins.filebrowser.options')"
        :aria-label="$t('plugins.filebrowser.options')"
        :aria-expanded="areOptionsOpen"
        @click="areOptionsOpen = !areOptionsOpen"
      >
        <AdjustmentsHorizontalIcon class="h-5 w-5" />
      </button>
    </div>

    <div
      v-if="areOptionsOpen"
      class="flex flex-col gap-2 rounded-control border border-line bg-surface-2/50 p-3"
    >
      <div class="flex flex-wrap items-center gap-2">
        <label class="tns-label" for="filebrowser-sort">
          {{ $t('plugins.filebrowser.sortBy') }}
        </label>
        <select
          id="filebrowser-sort"
          v-model="sortKeyModel"
          class="tns-select w-auto! min-w-0 flex-1"
        >
          <option value="name">{{ $t('plugins.filebrowser.sortName') }}</option>
          <option value="modified">{{ $t('plugins.filebrowser.sortModified') }}</option>
          <option value="size">{{ $t('plugins.filebrowser.sortSize') }}</option>
        </select>
        <button
          type="button"
          class="tns-btn-secondary w-auto! shrink-0 px-3!"
          :title="sortDirLabel"
          :aria-label="sortDirLabel"
          @click="$emit('toggle-sort-dir')"
        >
          <ArrowUpIcon
            class="h-5 w-5 transition-transform"
            :class="{ 'rotate-180': sortDir === 'desc' }"
          />
        </button>
      </div>
      <label class="flex min-h-touch cursor-pointer items-center gap-2 text-sm text-content">
        <input
          v-model="imagesOnlyModel"
          type="checkbox"
          class="h-5 w-5 rounded border-line-strong bg-surface-2 text-accent-action"
        />
        <span>{{ $t('plugins.filebrowser.imagesOnly') }}</span>
      </label>
      <div class="flex flex-wrap gap-2">
        <input
          v-model="newFolderNameModel"
          class="tns-input min-w-40 flex-1"
          :placeholder="$t('plugins.filebrowser.newFolderPlaceholder')"
          @keydown.enter="$emit('create-directory')"
        />
        <button
          type="button"
          class="tns-btn-secondary w-auto! grow sm:grow-0"
          :disabled="isLoading || !hasPath || !newFolderName.trim()"
          @click="$emit('create-directory')"
        >
          <FolderPlusIcon class="h-5 w-5" />
          {{ $t('plugins.filebrowser.createFolder') }}
        </button>
      </div>
    </div>

    <div class="flex items-center justify-between gap-2 text-xs text-content-muted">
      <span>
        {{
          $t('plugins.filebrowser.contents', { directories: directoriesCount, files: filesCount })
        }}
      </span>
      <button
        type="button"
        class="min-h-touch px-2 text-sm text-accent disabled:opacity-50"
        :disabled="isLoading || (!directoriesCount && !filesCount)"
        @click="$emit('select-all')"
      >
        {{ $t('plugins.filebrowser.selectAll') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  ArrowUpIcon,
  FolderPlusIcon,
  PhotoIcon,
} from '@heroicons/vue/24/outline';

const props = defineProps({
  hasPath: { type: Boolean, default: false },
  canGoUp: { type: Boolean, default: false },
  isLoading: { type: Boolean, default: false },
  showImagesOnly: { type: Boolean, default: true },
  searchQuery: { type: String, default: '' },
  sortKey: { type: String, default: 'name' },
  sortDir: { type: String, default: 'asc' },
  directoriesCount: { type: Number, default: 0 },
  filesCount: { type: Number, default: 0 },
  newFolderName: { type: String, default: '' },
  breadcrumbs: { type: Array, default: () => [] },
});

const emit = defineEmits([
  'jump-to-image-path',
  'go-up',
  'refresh',
  'create-directory',
  'browse',
  'select-all',
  'toggle-sort-dir',
  'update:showImagesOnly',
  'update:newFolderName',
  'update:searchQuery',
  'update:sortKey',
]);

const { t } = useI18n();

const path = ref(null);
const areOptionsOpen = ref(false);

const sortDirLabel = computed(() =>
  props.sortDir === 'asc' ? t('plugins.filebrowser.sortAsc') : t('plugins.filebrowser.sortDesc')
);

function model(prop, event) {
  return computed({
    get: () => props[prop],
    set: (value) => emit(event, value),
  });
}

const imagesOnlyModel = model('showImagesOnly', 'update:showImagesOnly');
const newFolderNameModel = model('newFolderName', 'update:newFolderName');
const searchModel = model('searchQuery', 'update:searchQuery');
const sortKeyModel = model('sortKey', 'update:sortKey');

watch(
  () => props.breadcrumbs,
  async () => {
    await nextTick();
    if (path.value) path.value.scrollLeft = path.value.scrollWidth;
  }
);
</script>
