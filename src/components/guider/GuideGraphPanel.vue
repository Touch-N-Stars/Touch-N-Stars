<template>
  <!-- The guide graph with its header. The header holds everything that can be tapped, so nothing
       lies over the chart. On a wide panel the legend moves up into the header's row. -->
  <section
    class="@container flex flex-col"
    :style="panelStyle"
    data-testid="guide-graph"
    :data-stage="stage"
    :data-strip="strip"
  >
    <div class="flex shrink-0 flex-wrap items-center" data-testid="guide-graph-header">
      <GuideGraphGrip :disabled="strip" aria-describedby="guide-graph-rms">
        <GuideGraphRms
          id="guide-graph-rms"
          :inline="collapsed"
          :class="{ '@max-[17rem]:hidden': !collapsed }"
        />
      </GuideGraphGrip>
      <template v-if="!collapsed">
        <GuideGraphLegend
          v-if="!strip"
          class="order-last basis-full @min-[28.5rem]:order-none @min-[28.5rem]:basis-54 @min-[28.5rem]:self-start @min-[28.5rem]:pt-1 @xl:basis-88"
        />
        <GuideGraphRms class="order-1 basis-full pb-1 @min-[17rem]:hidden" />
        <button
          v-if="store.isPINS"
          type="button"
          class="graph-action"
          :aria-label="$t('components.guider.graphPanel.settings')"
          :title="$t('components.guider.graphPanel.settings')"
          data-testid="guide-graph-settings"
          @click="showSettings = true"
        >
          <Cog6ToothIcon class="size-5" />
        </button>
        <button
          v-if="store.isPINS"
          type="button"
          class="graph-action"
          :aria-label="$t('components.guider.clearGraph')"
          :title="$t('components.guider.clearGraph')"
          :disabled="isClearing"
          data-testid="guide-graph-clear"
          @click="clearGraph"
        >
          <TrashIcon class="size-5" />
        </button>
        <button
          type="button"
          class="graph-action"
          :aria-label="$t('components.guider.graphPanel.hide')"
          :title="$t('components.guider.graphPanel.hide')"
          data-testid="guide-graph-hide"
          @click="statusBarStore.setGraphStage('minimal')"
        >
          <ChevronDownIcon class="size-5" />
        </button>
      </template>
    </div>

    <div v-show="!collapsed && !strip" class="flex min-h-0 flex-col overflow-y-auto">
      <slot />
      <GuiderGraph :style="chartStyle" />
      <!-- Hidden, not removed: mounting it again would ask PHD2 for all its parameters -->
      <div
        v-show="stage === 'expanded'"
        class="flex shrink-0 gap-3 overflow-x-auto scrollbar-hide px-2 pb-2"
        data-testid="guide-graph-stats"
      >
        <GuiderStats v-if="store.guiderInfo.Connected" />
      </div>
    </div>

    <Modal :show="showSettings" @close="showSettings = false">
      <template #header>
        <h2 class="text-lg font-bold">{{ $t('components.guider.graphPanel.settings') }}</h2>
      </template>
      <template #body>
        <Phd2GraphSettings />
      </template>
    </Modal>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon, Cog6ToothIcon, TrashIcon } from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import { useOrientation } from '@/composables/useOrientation';
import { apiStore } from '@/store/store';
import { useGuiderStore } from '@/store/guiderStore';
import { useStatusBarStore } from '@/store/statusBarStore';
import { useToastStore } from '@/store/toastStore';
import GuideGraphGrip from './GuideGraphGrip.vue';
import GuideGraphLegend from './GuideGraphLegend.vue';
import GuideGraphRms from './GuideGraphRms.vue';
import GuiderGraph from './GuiderGraph.vue';
import GuiderStats from './GuiderStats.vue';
import Phd2GraphSettings from './PHD2/pins/Phd2GraphSettings.vue';
import { graphMaxHeight, needsInlineSettings } from './guideGraphLayout';

const { t } = useI18n();
const store = apiStore();
const guiderStore = useGuiderStore();
const statusBarStore = useStatusBarStore();
const toastStore = useToastStore();
const { isLandscape, orientation } = useOrientation();

const stage = computed(() => statusBarStore.graphStage);
const collapsed = computed(() => stage.value === 'minimal' || stage.value === 'collapsed');
// A page that needs the room leaves the graph its header with the RMS values.
const strip = computed(() => statusBarStore.graphIsStrip);

const panelStyle = computed(() => ({
  maxHeight: graphMaxHeight({
    inPage: statusBarStore.graphInPage,
    isLandscape: isLandscape.value,
    pageRoom: statusBarStore.pageRoom,
    fullScreen: store.showSkyAtlas,
    inlineSettings:
      store.guiderInfo.DeviceId === 'PHD2_Single' && needsInlineSettings(orientation.value),
  }),
}));

// In short landscape layouts the graph has a single 48px header. Fit the
// complete plot below it, with the extra statistics accessible by scrolling.
const chartStyle = computed(() => {
  const compact = stage.value === 'compact';
  if (
    isLandscape.value &&
    orientation.value.height <= 480 &&
    (store.showSkyAtlas || statusBarStore.graphInPage)
  ) {
    const target = compact ? '18vh' : '28vh';
    return {
      flexShrink: 0,
      height: `clamp(1.25rem, calc(${panelStyle.value.maxHeight} - 3rem), ${target})`,
    };
  }
  return compact
    ? { flexBasis: '19vh', minHeight: '5rem' }
    : { flexBasis: '34vh', minHeight: '6rem' };
});

const showSettings = ref(false);
const isClearing = ref(false);

async function clearGraph() {
  const confirmed = await toastStore.showConfirmation(
    t('components.guider.clearGraph'),
    t('components.guider.clearGraphConfirm'),
    t('components.guider.clearGraph'),
    t('common.cancel')
  );
  if (!confirmed) return;

  isClearing.value = true;
  try {
    await guiderStore.clearGraph();
  } catch {
    toastStore.showToast({
      type: 'error',
      title: t('components.guider.clearGraph'),
      message: t('components.guider.clearGraphError'),
    });
  } finally {
    isClearing.value = false;
  }
}
</script>

<style scoped>
@reference '../../assets/tailwind.css';

.graph-action {
  @apply grid size-touch shrink-0 place-items-center rounded-control text-content-muted transition-colors hover:text-content disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50;
}
</style>
