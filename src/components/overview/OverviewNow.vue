<template>
  <!-- Where the night stands, on one page: before the sequence what is missing, while it runs
       whether anybody has to act, afterwards what came out of it. -->
  <div class="mx-auto flex max-w-6xl flex-col gap-3">
    <PinsUpdateNotice />
    <div class="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
      <div class="flex min-w-0 flex-col gap-3 md:order-2">
        <OverviewRunning
          v-if="running"
          :target="targetName"
          :progress="progress"
          :timeLeft="timeLeft"
          :triggers="flipTriggers"
          :span="span"
          :nowMs="nowMs"
          :firstMs="tonight.firstMs"
          @verdict="verdict = $event"
        />
        <OverviewReady
          v-else-if="!ranThrough"
          :hasSequence="hasSequence"
          :targets="targetNames"
          :timeLeft="timeLeft"
          :span="span"
          :nowMs="nowMs"
          :connectLeads="connectLeads"
        />
        <section v-else class="tns-card flex flex-col gap-1">
          <h1 class="flex items-center gap-2.5 text-lg font-bold text-content">
            <span class="tns-dot w-3! h-3! bg-status-ok"></span>
            {{ $t('components.overview.finished') }}
          </h1>
          <p class="text-sm text-content-muted">{{ $t('components.overview.finishedHint') }}</p>
        </section>

        <!-- On a phone the picture leads, unless somebody has to act or the evening's steps are due -->
        <OverviewPicture
          v-if="!isWide"
          :nowMs="nowMs"
          :class="{ 'order-first': pictureLeads }"
          :large="pictureLeads"
        />
        <OverviewTiles v-if="running" :triggers="flipTriggers" />
        <OverviewHfr v-if="running || hfrPoints.length >= 2" :points="hfrPoints" />

        <div
          v-if="tonight.count > 0"
          class="tns-stat-tile min-h-0! flex-row! items-center justify-between gap-3"
        >
          <span class="tns-stat-label">{{ $t('components.overview.tonight') }}</span>
          <span class="text-sm font-semibold text-content">
            {{ $t('components.overview.pictures', { count: tonight.count }) }} ·
            {{ formatDuration(tonight.seconds) }}
          </span>
        </div>
      </div>
      <OverviewPicture v-if="isWide" :nowMs="nowMs" class="md:order-1" />
    </div>

    <div class="tns-action-bar flex gap-2 bg-ground!">
      <router-link
        to="/sequence"
        :class="
          running || ranThrough || connectLeads || hasSequence
            ? 'tns-btn-secondary'
            : 'tns-btn-primary'
        "
      >
        {{ $t('components.overview.openSequence') }}
      </router-link>
      <button
        v-if="running"
        type="button"
        class="tns-btn-secondary"
        data-testid="main-action"
        @click="sequenceStore.stopSequence()"
      >
        <PauseIcon class="h-5 w-5 shrink-0" />
        {{ $t('components.sequence.pauseSequence') }}
      </button>
      <router-link
        v-else-if="ranThrough"
        to="/flats"
        class="tns-btn-primary"
        data-testid="main-action"
      >
        {{ $t('components.simpleMode.steps.flats.start') }}
      </router-link>
      <SimpleActionButton v-else-if="connectLeads" class="w-full" lead :action="connectAction" />
      <button
        v-else-if="hasSequence"
        type="button"
        class="tns-btn-primary"
        data-testid="main-action"
        :disabled="starting"
        :aria-busy="starting"
        @click="startSequence"
      >
        <Spinner v-if="starting" size="sm" />
        <PlayIcon v-else class="h-5 w-5 shrink-0" />
        {{ $t('components.sequence.startSequence') }}
      </button>
    </div>

    <SequencePreflightDialog :warnings="preflightWarnings" @answer="answerPreflight" />
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import { PauseIcon, PlayIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { useImagetStore } from '@/store/imageStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import OverviewHfr from '@/components/overview/OverviewHfr.vue';
import OverviewPicture from '@/components/overview/OverviewPicture.vue';
import OverviewReady from '@/components/overview/OverviewReady.vue';
import OverviewRunning from '@/components/overview/OverviewRunning.vue';
import OverviewTiles from '@/components/overview/OverviewTiles.vue';
import PinsUpdateNotice from '@/components/pins/PinsUpdateNotice.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import SimpleActionButton from '@/components/simpleMode/SimpleActionButton.vue';
import SequencePreflightDialog from '@/components/sequence/SequencePreflightDialog.vue';
import { useConnectAction } from '@/composables/useConnectAction';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { usePolling } from '@/composables/usePolling';
import { useSequenceStart } from '@/composables/useSequenceStart';
import { nightSpan } from '@/utils/nightLine';
import { siteFromProfile } from '@/utils/planLimits';
import { historyEntryKey, isHistoryEntryDeleted } from '@/utils/imageHistoryUtils';
import { hfrOfNight, isInNight, nightKey } from '@/utils/simpleMode';
import { formatDuration } from '@/utils/sequenceSimple';
import { runningTarget } from '@/utils/sequenceFlow';
import { collectDsoContainers, dsoContainerName } from '@/utils/sequenceTargets';
import {
  meridianFlipTriggers,
  runningProgress,
  sequenceHasSteps,
  sequenceRanThrough,
  sequenceTimeLeft,
} from '@/utils/sequenceProgress';

const store = apiStore();
const imageStore = useImagetStore();
const sequenceStore = useSequenceStore();
const sequenceV2Store = useSequenceV2Store();
const { preflightWarnings, answerPreflight, starting, startSequence } = useSequenceStart();

// The picture stands beside the cards from here on (Tailwind's md)
const isWide = useMediaQuery('(min-width: 768px)');

// A local clock, not a backend poll: "2 minutes ago" and the night move on
const nowMs = ref(Date.now());
usePolling(() => (nowMs.value = Date.now()), 30000, { immediate: false });

// Quantized to the clock above: the sun is looked up every half minute, not with every poll
const span = computed(() => nightSpan(nowMs.value, siteFromProfile(store.profileInfo)));

const verdict = ref('waiting');
const pictureLeads = computed(
  () => running.value && !['warn', 'danger'].includes(verdict.value) && tonight.value.count > 0
);

// --- The sequence. Without the plugin's editor (older plugins) there is no tree: then the page
// tells what the devices know and leaves the rest out.
const tree = computed(() =>
  store.sequenceEditorAvailable && sequenceV2Store.loaded ? sequenceV2Store.data : []
);
const running = computed(() => Boolean(sequenceStore.sequenceRunning));
const hasSequence = computed(() =>
  tree.value.length ? sequenceHasSteps(tree.value) : Boolean(sequenceStore.sequenceIsLoaded)
);
const ranThrough = computed(() => !running.value && sequenceRanThrough(tree.value));
const progress = computed(() => runningProgress(tree.value));
const timeLeft = computed(() => sequenceTimeLeft(tree.value));
const flipTriggers = computed(() => (tree.value.length ? meridianFlipTriggers(tree.value) : null));
const targetName = computed(
  () => dsoContainerName(runningTarget(tree.value)) || sequenceStore.targetName || ''
);
const targetNames = computed(() =>
  collectDsoContainers(tree.value)
    .filter(({ Status }) => !['FINISHED', 'SKIPPED', 'DISABLED'].includes(Status))
    .map(dsoContainerName)
    .filter(Boolean)
);

// Without the camera or the mount there is nothing to start; any other device may be left out on
// purpose. No device at all: the setup assistant is what connectAction offers.
const { equipmentToConnect, isDeviceConnected } = useEquipmentConnection();
const connectAction = useConnectAction();
const connectLeads = computed(
  () =>
    !running.value &&
    !ranThrough.value &&
    (equipmentToConnect.value.length === 0 ||
      equipmentToConnect.value.some(
        ({ apiName }) => ['camera', 'mount'].includes(apiName) && !isDeviceConnected(apiName)
      ))
);

// --- What the night has brought so far
const tonight = computed(() => {
  const night = nightKey(new Date(nowMs.value));
  const lights = (store.imageHistoryInfo ?? []).filter(
    (entry) => entry?.ImageType === 'LIGHT' && isInNight(entry.Date, night)
  );
  return {
    count: lights.length,
    firstMs: lights.length
      ? Math.min(...lights.map(({ Date: at }) => new Date(at).getTime()))
      : null,
    seconds: lights.reduce((sum, entry) => sum + (Number(entry.ExposureTime) || 0), 0),
  };
});

const isDeleted = (entry, index) =>
  isHistoryEntryDeleted(entry, historyEntryKey(index, entry), imageStore.deletedHistoryKeys);
const hfrPoints = computed(() =>
  hfrOfNight(store.imageHistoryInfo, nightKey(new Date(nowMs.value)), isDeleted)
);

// Same ownership as the sequence editor: the page polls the tree while it is open and starts
// again when the backend is back (a connection loss stops the poll).
watch(
  () => store.isBackendReachable && store.sequenceEditorAvailable,
  (available) => {
    if (available && !sequenceV2Store.isFetching()) sequenceV2Store.startPolling();
  }
);
onMounted(() => {
  if (store.sequenceEditorAvailable) sequenceV2Store.startPolling();
});
onUnmounted(() => sequenceV2Store.stopPolling());
</script>
