<template>
  <!-- The newest saved picture; a tap opens it full size with zoom, loupe and histogram -->
  <div>
    <button
      type="button"
      class="relative flex min-h-32 w-full items-center justify-center overflow-hidden rounded-card border border-line bg-surface-1"
      :disabled="!shown"
      data-testid="overview-picture"
      @click="viewerIndex = shown.index"
    >
      <img
        v-if="shown"
        :src="shown.url"
        :alt="$t('components.simpleMode.live.lastPicture')"
        class="w-full object-cover md:max-h-[60vh]"
        :class="[large ? 'max-h-[32vh]' : 'max-h-56', { 'leave-room': showsPrevious }]"
      />
      <Spinner v-else-if="loading" class="text-accent" />
      <span v-else-if="!failed" class="flex items-center gap-2 p-4 text-sm text-content-muted">
        <CameraIcon class="h-5 w-5 shrink-0" />
        {{ $t('components.overview.noPicture') }}
      </span>
      <CameraIcon v-else class="h-6 w-6 text-content-faint" />
      <span
        v-if="shown"
        class="absolute bottom-2 left-2 right-2 w-fit max-w-full truncate rounded-chip bg-surface-1/90 px-2.5 py-1 text-xs text-content"
      >
        {{ caption }}
      </span>
    </button>
    <div
      v-if="failed"
      class="mt-2 flex items-center gap-2.5 text-sm text-content"
      role="alert"
      data-testid="overview-picture-failed"
    >
      <span class="tns-dot shrink-0 bg-status-warn"></span>
      <span class="min-w-0 flex-1 break-words">{{ $t('components.overview.pictureFailed') }}</span>
      <button type="button" class="tns-btn-secondary w-auto! shrink-0" @click="reload">
        {{ $t('components.mountDriverFinder.retry') }}
      </button>
    </div>
    <OverviewThumbnails
      v-if="showsPrevious"
      class="mt-2"
      :indices="previous"
      @open="viewerIndex = $event"
    />
    <HistoryImageViewer
      v-model="viewerIndex"
      :order="order"
      :entries="store.imageHistoryInfo ?? []"
    />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMediaQuery } from '@vueuse/core';
import { CameraIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useImagetStore } from '@/store/imageStore';
import HistoryImageViewer from '@/components/imageHistory/HistoryImageViewer.vue';
import OverviewThumbnails from '@/components/overview/OverviewThumbnails.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { fmt } from '@/composables/useImagingQuality';
import { useShownPicture } from '@/composables/useShownPicture';
import { historyEntryKey, isHistoryEntryDeleted } from '@/utils/imageHistoryUtils';
import { latestPicture } from '@/utils/simpleMode';

const props = defineProps({
  nowMs: { type: Number, required: true },
  /** Leads the page on a phone */
  large: { type: Boolean, default: false },
});

const { t } = useI18n();
const store = apiStore();
const imageStore = useImagetStore();

const isDeleted = (entry, index) =>
  isHistoryEntryDeleted(entry, historyEntryKey(index, entry), imageStore.deletedHistoryKeys);
const picture = computed(() =>
  latestPicture({ preview: null, history: store.imageHistoryInfo, isDeleted })
);
const { shown, loading, failed, reload } = useShownPicture(picture);

// Full size: absolute history index, null = closed. Browsing goes from old to new.
const viewerIndex = ref(null);
const order = computed(() =>
  (store.imageHistoryInfo ?? []).flatMap((entry, index) =>
    entry && !isDeleted(entry, index) ? [index] : []
  )
);

// The three pictures before the newest, newest first. Not on a phone, not even held sideways:
// there they would push the tiles out of view.
const hasRoom = useMediaQuery('(min-width: 768px) and (min-height: 481px)');
const previous = computed(() =>
  order.value
    .filter((index) => index !== picture.value?.index)
    .slice(-3)
    .reverse()
);
const showsPrevious = computed(() => hasRoom.value && previous.value.length > 0);

const L = 'components.simpleMode.live';
const caption = computed(() => {
  const { entry, atMs } = shown.value ?? {};
  if (!entry) return '';
  const minutes = Math.floor((props.nowMs - atMs) / 60000);
  return [
    minutes < 1
      ? t(`${L}.justNow`)
      : minutes < 60
        ? t(`${L}.minutesAgo`, { minutes })
        : new Date(atMs).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }),
    entry.Filter,
    entry.HFR > 0 && t(`${L}.hfrValue`, { hfr: fmt(entry.HFR) }),
    entry.Stars > 0 && t(`${L}.starsValue`, { stars: entry.Stars }, entry.Stars),
  ]
    .filter(Boolean)
    .join(' · ');
});
</script>

<style scoped>
/* Low windows: the picture gives way, so the row below it ends above the action bar. Taken off
   the height: status bar, action bar, the row, the gaps, and the navigation where it is on top. */
.leave-room {
  --taken: calc(
    var(--statusbar-height) + env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px) +
      var(--subnav-offset, 0px) + 17rem
  );
  max-height: min(60vh, calc(100dvh - var(--taken)));
}
:root[data-orientation='portrait'] .leave-room {
  max-height: min(60vh, calc(100dvh - var(--taken) - var(--nav-bar-top)));
}
</style>
