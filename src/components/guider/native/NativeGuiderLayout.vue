<template>
  <div class="native-guider">
    <SubNav :items="tabs" v-model:activeItem="currentTab" />

    <div class="px-2 sm:px-3 py-3 mx-auto w-full max-w-7xl flex flex-col gap-3">
      <!-- Not connected: status + settings stay usable (camera setup before the first connect) -->
      <div
        v-if="!store.isAvailable"
        class="rounded-card border border-status-warn/40 bg-status-warn/10 p-3 flex flex-col gap-1"
      >
        <p class="text-sm font-semibold text-status-warn">
          {{ t('components.guider.native.notConnected') }}
        </p>
        <p class="text-xs text-content-muted">
          {{ store.summary.reason || t('components.guider.native.notConnectedHint') }}
        </p>
        <ConnectDevice device="guider" class="mt-2" />
      </div>

      <template v-if="currentTab !== 'settings'">
        <NativeStateStrip :collapsible="!isWide" />
      </template>

      <!-- A coach session runs while another tab is shown: one tap back to it -->
      <button
        v-if="store.coachRunning && currentTab !== 'coach'"
        type="button"
        class="flex min-h-touch w-full items-center gap-2 rounded-card border border-accent/40 bg-accent/10 px-3 text-left text-sm"
        data-testid="coach-running-banner"
        @click="currentTab = 'coach'"
      >
        <AcademicCapIcon class="h-5 w-5 shrink-0 text-accent" />
        <span class="min-w-0 flex-1 truncate font-semibold text-accent">{{ coachBannerText }}</span>
        <span class="shrink-0 text-xs font-semibold uppercase text-accent">
          {{ t('components.guider.native.coach.banner.open') }}
        </span>
      </button>

      <!-- Phone / small tablet: one panel per tab -->
      <template v-if="!isWide">
        <template v-if="currentTab === 'guiding'">
          <SegmentTabs v-model="view" :tabs="views" />
          <NativeFrameView v-if="view === 'frame'" :active="pageVisible" />
          <template v-else>
            <NativeGuideGraph v-model:window="graphWindow" v-model:unit="graphUnit" />
            <NativeTargetPlot :window="graphWindow" :unit="graphUnit" :active="pageVisible" />
          </template>
        </template>
        <template v-else-if="currentTab === 'analysis'">
          <SegmentTabs v-model="report" :tabs="reports" />
          <NativeStatsCard v-if="report === 'stats'" />
          <NativeCalibrationCard v-else-if="report === 'calibration'" />
          <NativeIncidentsTab v-else-if="report === 'incidents'" />
          <NativeEventLog v-else max-height="60vh" />
        </template>
        <NativeCoachTab v-else-if="currentTab === 'coach'" />
        <NativeSettingsSheet v-else-if="currentTab === 'settings'" />
      </template>

      <!-- Tablet landscape / desktop: dashboard grid -->
      <template v-else>
        <div v-if="currentTab === 'dashboard'" class="grid grid-cols-12 gap-3">
          <div class="col-span-7 min-w-0">
            <NativeFrameView :active="pageVisible" max-height="58vh" />
          </div>
          <div class="col-span-5 min-w-0 flex flex-col gap-3">
            <NativeTargetPlot :window="graphWindow" :unit="graphUnit" :active="pageVisible" />
            <NativeStatsCard />
          </div>
          <div class="col-span-12 min-w-0">
            <NativeGuideGraph v-model:window="graphWindow" v-model:unit="graphUnit" compact />
          </div>
          <div class="col-span-5 min-w-0">
            <NativeCalibrationCard />
          </div>
          <div class="col-span-7 min-w-0">
            <NativeEventLog max-height="24rem" />
          </div>
        </div>
        <div v-else-if="currentTab === 'coach'" class="max-w-3xl w-full mx-auto">
          <NativeCoachTab />
        </div>
        <div v-else-if="currentTab === 'incidents'" class="max-w-3xl w-full mx-auto">
          <NativeIncidentsTab />
        </div>
        <div v-else class="max-w-5xl w-full mx-auto">
          <NativeSettingsSheet twoPanes />
        </div>
      </template>

      <NativeGuiderControls
        v-if="store.isAvailable && !['settings', 'coach'].includes(currentTab)"
      />
    </div>

    <!-- Flight recorder replay (full screen), opened from the Incidents tab, an alert or a toast -->
    <NativeIncidentReplay
      v-if="store.replayIncidentId"
      :key="store.replayIncidentId"
      :id="store.replayIncidentId"
      @close="store.closeReplay()"
    />
  </div>
</template>

<script>
// Remember the tab and graph options across visits within one app session. Outside of
// setup, which runs anew with every visit.
let lastPhoneTab = 'guiding';
let lastView = 'frame';
let lastReport = 'stats';
let lastWideTab = 'dashboard';
let lastGraphWindow = 100;
let lastGraphUnit = 'arcsec';
</script>

<script setup>
import ConnectDevice from '@/components/equipment/ConnectDevice.vue';
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { AcademicCapIcon } from '@heroicons/vue/24/outline';
import SegmentTabs from '@/components/helpers/SegmentTabs.vue';
import SubNav from '@/components/SubNav.vue';
import { useOrientation } from '@/composables/useOrientation';
import { useNativeGuiderStore } from '@/store/nativeGuiderStore';
import { isAppBackgrounded, useBackgroundAwarePolling } from '@/utils/appLifecycle';
import NativeStateStrip from './NativeStateStrip.vue';
import NativeGuiderControls from './NativeGuiderControls.vue';
import NativeFrameView from './NativeFrameView.vue';
import NativeGuideGraph from './NativeGuideGraph.vue';
import NativeTargetPlot from './NativeTargetPlot.vue';
import NativeStatsCard from './NativeStatsCard.vue';
import NativeCalibrationCard from './NativeCalibrationCard.vue';
import NativeEventLog from './NativeEventLog.vue';
import NativeSettingsSheet from './NativeSettingsSheet.vue';
import { badgeText } from '@/utils/nativeGuiderIncidents';

// The Coach, the Incidents tab and the replay load when first shown.
const NativeCoachTab = defineAsyncComponent(() => import('./coach/NativeCoachTab.vue'));
const NativeIncidentsTab = defineAsyncComponent(() => import('./incidents/NativeIncidentsTab.vue'));
const NativeIncidentReplay = defineAsyncComponent(
  () => import('./incidents/NativeIncidentReplay.vue')
);

const WIDE_MIN_WIDTH = 1024;

const { t, te } = useI18n();
const store = useNativeGuiderStore();
const { orientation } = useOrientation();

const isWide = computed(() => orientation.value.width >= WIDE_MIN_WIDTH);
const pageVisible = computed(() => !isAppBackgrounded.value);
// Declared before the tabs: the incidents tab's badge reads it, and picking the first tab
// below reads the tabs. Its value is set once the tabs exist.
const currentTab = ref(null);

// Incidents saved since the tab was last opened (none while it is open).
const incidentsTab = computed(() => ({
  name: t('components.guider.native.tabs.incidents'),
  value: 'incidents',
  badge: currentTab.value === 'incidents' ? '' : badgeText(store.unseenIncidents),
}));

// What the two phone tabs show below the state
const tabName = (tab) => t(`components.guider.native.tabs.${tab}`);
const view = ref(lastView);
const report = ref(lastReport);
watch(view, (value) => (lastView = value));
watch(report, (value) => (lastReport = value));
const views = computed(() => ['frame', 'graph'].map((value) => ({ value, label: tabName(value) })));
const reports = computed(() =>
  ['stats', 'calibration', 'incidents', 'log'].map((value) => {
    const unseen = value === 'incidents' ? incidentsBadge.value : '';
    return { value, label: unseen ? `${tabName(value)} (${unseen})` : tabName(value) };
  })
);
const incidentsBadge = computed(() =>
  currentTab.value === 'analysis' && report.value === 'incidents'
    ? ''
    : badgeText(store.unseenIncidents)
);

const tabs = computed(() =>
  isWide.value
    ? [
        { name: t('components.guider.native.tabs.dashboard'), value: 'dashboard' },
        { name: t('components.guider.native.tabs.coach'), value: 'coach' },
        incidentsTab.value,
        { name: t('components.guider.native.tabs.settings'), value: 'settings' },
      ]
    : [
        { name: tabName('dashboard'), value: 'guiding' },
        { name: tabName('analysis'), value: 'analysis', badge: incidentsBadge.value },
        { name: tabName('coach'), value: 'coach' },
        { name: t('components.guider.native.tabs.settings'), value: 'settings' },
      ]
);

// Another page can open a tab directly (/guider?tab=coach, e.g. from the simple mode).
const route = useRoute();
const requestedTab = tabs.value.some((tab) => tab.value === route?.query?.tab)
  ? route.query.tab
  : null;
currentTab.value = requestedTab ?? (isWide.value ? lastWideTab : lastPhoneTab);
// Shared by the guide graph and the target plot.
const graphWindow = ref(lastGraphWindow);
const graphUnit = ref(lastGraphUnit);
watch(graphWindow, (value) => (lastGraphWindow = value));
watch(graphUnit, (value) => (lastGraphUnit = value));

watch(isWide, (wide) => {
  if (['settings', 'coach'].includes(currentTab.value)) return;
  // The incidents have a tab of their own only where there is room
  if (!wide && currentTab.value === 'incidents') {
    report.value = 'incidents';
    currentTab.value = 'analysis';
  } else if (wide && currentTab.value === 'analysis' && report.value === 'incidents') {
    currentTab.value = 'incidents';
  } else {
    currentTab.value = wide ? 'dashboard' : 'guiding';
  }
});
// At once, so that a tab opened by a link is remembered too
watch(
  [currentTab, isWide],
  ([tab, wide]) => {
    if (wide) lastWideTab = tab;
    else lastPhoneTab = tab;
  },
  { immediate: true }
);

const coachBannerText = computed(() => {
  const coach = store.coach;
  const step = coach?.step;
  const stepKey = `components.guider.native.coach.steps.${step}.name`;
  const stepName = step && te(stepKey) ? t(stepKey) : step || '';
  const progress = Number(coach?.progress);
  return t('components.guider.native.coach.banner.running', {
    step: stepName || t('components.guider.native.coach.title'),
    percent: Number.isFinite(progress) ? Math.round(Math.min(1, Math.max(0, progress)) * 100) : 0,
  });
});

// Status every 2 s as the source of truth next to the WebSocket feed (see nativeGuiderStore).
const pollActive = ref(true);
useBackgroundAwarePolling(() => store.refreshStatus(), 2000, pollActive, { immediate: true });

// A newly available guider loads its history in the store (refreshStatus / 'hello').
// Incidents are listed also while the native guider is selected but not connected (the tab badge).
onMounted(() => {
  if (store.isAvailable) store.loadHistory();
  store.loadIncidents();
});
watch(
  () => store.isAvailable,
  (available) => {
    if (available) store.loadIncidents();
  }
);

// A replay belongs to this page.
onBeforeUnmount(() => store.closeReplay());
</script>
