<template>
  <div class="mx-auto flex max-w-6xl flex-col gap-4">
    <div class="flex items-center justify-end gap-2">
      <ImageFilterControls v-if="hasImages" class="flex-1" />
      <button
        type="button"
        class="flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-3 text-content focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        :aria-label="$t('components.sequence.monitor.settings.title')"
        @click="showSettings = true"
      >
        <Cog6ToothIcon class="h-6 w-6" />
      </button>
    </div>

    <!-- PINS: the session timeline has the HFR chart's statistics too, and shows slews, solves and
         focus runs before the first frame exists -->
    <SessionTimeline v-if="showsTimeline" />
    <div v-else-if="hasImages && view.showImgStatsGraph" class="tns-card p-1!">
      <SequenzGraph />
    </div>
    <p v-else-if="!hasImages" class="tns-card text-center text-content-muted">
      {{ $t('components.sequence.noSequenceData') }}
    </p>

    <section v-if="hasImages" class="tns-card">
      <h2 class="tns-section-title mb-2">
        {{ $t('components.sequence.totalExposureTime.title') }}
      </h2>
      <TotalExposureTime />
    </section>

    <section
      v-if="view.showGuiderAfGraph && store.focuserInfo.Connected"
      class="tns-card flex min-h-80 flex-col"
    >
      <h2 class="tns-section-title mb-2">{{ $t('components.focuser.last_autofocus') }}</h2>
      <AutofocusGrafik class="grow" />
    </section>

    <Modal
      :show="showSettings"
      zIndex="z-modal-raised"
      maxWidth="max-w-sm"
      @close="showSettings = false"
    >
      <template #header>
        <h2 class="text-xl font-bold">{{ $t('components.sequence.monitor.settings.title') }}</h2>
      </template>
      <template #body>
        <MonitorViewSetting class="w-full" />
      </template>
    </Modal>

    <!-- A picture picked in the timeline or the chart -->
    <HistoryImageViewer
      :modelValue="sequenceStore.selectedImageIndex"
      :order="order"
      :entries="store.imageHistoryInfo ?? []"
      @update:modelValue="sequenceStore.setSelectedImageIndex($event)"
    />
  </div>
</template>

<script setup>
import { computed, onUnmounted, ref } from 'vue';
import { Cog6ToothIcon } from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import AutofocusGrafik from '@/components/focuser/AfFnishGraph.vue';
import HistoryImageViewer from '@/components/imageHistory/HistoryImageViewer.vue';
import ImageFilterControls from '@/components/imageHistory/ImageFilterControls.vue';
import MonitorViewSetting from '@/components/imageHistory/MonitorViewSetting.vue';
import SequenzGraph from '@/components/imageHistory/SequenzGraph.vue';
import TotalExposureTime from '@/components/imageHistory/totalExposureTime.vue';
import SessionTimeline from '@/components/sessionTimeline/SessionTimeline.vue';
import { applyImageFilter } from '@/composables/useImageFilter';
import { apiStore } from '@/store/store';
import { useImagetStore } from '@/store/imageStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSettingsStore } from '@/store/settingsStore';
import { historyEntryKey, isHistoryEntryDeleted } from '@/utils/imageHistoryUtils';

const store = apiStore();
const imageStore = useImagetStore();
const sequenceStore = useSequenceStore();
const view = useSettingsStore().monitorViewSetting;

const showSettings = ref(false);
const hasImages = computed(() => store.imageHistoryInfo?.length > 0);
const showsTimeline = computed(() => store.isPINS && view.showImgStatsGraph);

// Browsing in the viewer stays within the filter above, from old to new
const order = computed(() => {
  const all = store.imageHistoryInfo ?? [];
  const shown = new Set(applyImageFilter(all, view.imageFilter));
  return all.flatMap((entry, index) =>
    shown.has(entry) &&
    !isHistoryEntryDeleted(entry, historyEntryKey(index, entry), imageStore.deletedHistoryKeys)
      ? [index]
      : []
  );
});

onUnmounted(() => sequenceStore.setSelectedImageIndex(null));
</script>
