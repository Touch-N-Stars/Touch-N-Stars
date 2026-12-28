<template>
  <div class="space-y-3 pb-36">
    <!-- Teleported, so the page being hidden under the sky atlas does not reach it -->
    <Teleport to="body">
      <ControlSequence v-show="!backendStore.showSkyAtlas" />
      <JumpToRunningButton
        v-if="
          sequenceStore.sequenceRunning &&
          sequenceStore.currentTab === 'showSequence' &&
          !backendStore.showSkyAtlas
        "
        :viewMode="viewMode"
      />
    </Teleport>

    <!-- Loading -->
    <div v-if="!store.loaded" class="flex items-center justify-center py-12 text-content-muted">
      <Spinner />
    </div>

    <template v-else>
      <!-- The simple mode keeps to its one view until the user opens the full one. Never locked:
           switching the layout edits nothing. -->
      <SequenceViewSwitch v-if="!simpleModeActive || viewMode !== 'simple'" />

      <!-- All views work on the same tree. v-if: the simple view only costs anything while it is shown. -->
      <div
        v-if="viewMode === 'simple'"
        :class="sequenceStore.sequenceControlsLocked ? 'pointer-events-none opacity-60' : ''"
      >
        <SequenceSimpleView @show-full="settingsStore.setSequenceViewMode('full')" />
      </div>

      <button
        v-if="simpleModeActive && viewMode === 'simple'"
        type="button"
        class="w-full min-h-touch flex items-center justify-center gap-1 text-sm text-content-faint hover:text-content-muted"
        @click="settingsStore.setSequenceViewMode('full')"
      >
        {{ $t('components.sequence.simple.openFull') }}
        <ChevronRightIcon class="w-4 h-4" />
      </button>

      <!-- The control lock does not grey the flow out: tapping for details stays possible while
           the sequence runs locked; the flow drops its edit controls by itself then. -->
      <SequenceFlowView v-if="viewMode === 'flow'" />

      <!-- v-show: keeps open editors and half-typed values of the full tree across a switch. -->
      <div
        v-show="viewMode === 'full'"
        :class="sequenceStore.sequenceControlsLocked ? 'pointer-events-none opacity-60' : ''"
      >
        <!-- Global Triggers. Purple marks this section the way the dots below mark the
             areas; like the item category colors, it stays outside the design tokens. -->
        <div
          class="bg-surface-2/60 backdrop-blur-sm rounded-lg shadow-lg transition-all duration-200"
          :class="
            activeGlobal
              ? 'border border-purple-400/70 shadow-purple-500/20'
              : 'border border-purple-600/30'
          "
        >
          <div
            class="flex items-center justify-between p-3 cursor-pointer hover:bg-surface-3/30 rounded-t-lg select-none"
            @click="store.toggleFolded(GLOBAL_FOLD_ID)"
          >
            <div class="flex items-center gap-2">
              <ChevronRightIcon
                class="w-4 h-4 text-content-muted transition-transform duration-200"
                :class="{ 'rotate-90': !store.isFolded(GLOBAL_FOLD_ID) }"
              />
              <div class="w-2 h-2 bg-purple-400 rounded-full shadow-sm shadow-purple-400/50" />
              <span class="font-medium text-purple-200">{{
                $t('components.sequence.globalTriggers')
              }}</span>
            </div>
          </div>
          <div v-if="!store.isFolded(GLOBAL_FOLD_ID)" class="p-3 pt-0 space-y-1.5">
            <SequenceItem
              v-for="trigger in store.globalTriggers"
              :key="trigger.Id"
              :item="trigger"
              :siblings="store.globalTriggers"
            />
            <div class="flex justify-center mt-1">
              <AddTypeButton
                :targetId="store.globalTriggers.at(-1)?.Id ?? store.data[0]?.Id ?? ''"
                mode="trigger"
                :insertAfter="store.globalTriggers.length > 0 ? true : null"
                containerName="Global"
                @open-change="(v) => (activeGlobal = v)"
              />
            </div>
          </div>
        </div>

        <!-- Start / Targets / End containers -->
        <div class="space-y-3 mt-3">
          <div
            v-for="(container, idx) in store.containers"
            :key="container.Id ?? idx"
            class="bg-surface-2/60 backdrop-blur-sm rounded-lg shadow-lg transition-all duration-200"
            :class="
              activeContainerMap[container.Id ?? idx]
                ? 'border border-blue-400/60 shadow-blue-500/20'
                : 'border border-line-strong'
            "
          >
            <!-- Container header -->
            <div
              class="flex items-center justify-between p-3 hover:bg-surface-3/30 rounded-t-lg select-none"
            >
              <div class="flex items-center gap-2">
                <ChevronRightIcon
                  class="w-4 h-4 text-content-muted transition-transform duration-200 cursor-pointer"
                  :class="{ 'rotate-90': !store.isFolded(container.Id) }"
                  @click="store.toggleFolded(container.Id)"
                />
                <div class="w-2 h-2 rounded-full" :class="containerDot(idx)" />
                <span
                  class="font-medium text-content cursor-pointer"
                  @click="store.toggleFolded(container.Id)"
                  >{{ container.Name }}</span
                >
              </div>
            </div>

            <!-- Container body with draggable items -->
            <div v-if="!store.isFolded(container.Id)" class="p-3 pt-0">
              <!-- Rendered even when empty, so rows from other containers can be dropped here.
                   The hint sits on top of the empty list and lets the drop through. -->
              <div v-if="container.Items" class="relative">
                <draggable
                  :list="container.Items"
                  item-key="Id"
                  handle=".drag-handle"
                  ghost-class="opacity-30"
                  :force-fallback="true"
                  class="space-y-1.5"
                  :class="{ 'min-h-12': !container.Items.length }"
                  :fallbackOnBody="true"
                  :disabled="sequenceStore.sequenceControlsLocked"
                  :group="store.canMoveAcrossContainers ? 'sequence-items' : null"
                  @change="(evt) => store.applyDrop(evt, container.Items, container.Id)"
                >
                  <template #item="{ element }">
                    <SequenceItem :item="element" :siblings="container.Items" />
                  </template>
                </draggable>
                <div
                  v-if="!container.Items.length"
                  class="pointer-events-none absolute inset-0 flex items-center justify-center text-content-faint text-xs"
                >
                  {{ $t('components.sequence.emptyContainer') }}
                </div>
              </div>
              <div v-else class="text-center py-4 text-content-faint text-xs">
                {{ $t('components.sequence.emptyContainer') }}
              </div>
              <div class="flex justify-center mt-2">
                <AddTypeButton
                  :targetId="container.Items?.at(-1)?.Id ?? container.Id"
                  mode="item"
                  :insertAfter="(container.Items?.length ?? 0) > 0 ? true : null"
                  :containerName="container.Name"
                  @open-change="(v) => (activeContainerMap[container.Id ?? idx] = v)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        v-if="sequenceStore.sequenceControlsLocked"
        class="text-xs text-status-warn bg-status-warn/10 border border-status-warn/40 rounded-md px-3 py-2"
      >
        {{ seqT('controlsLockedMessage') }}
      </div>
    </template>
  </div>
</template>

<script setup>
import { usePlanTerms } from '@/composables/usePlanTerms';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { computed, reactive, ref, watch, onMounted, onUnmounted } from 'vue';
import draggable from 'vuedraggable';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { GLOBAL_FOLD_ID } from '@/utils/sequenceFolds';
import SequenceItem from './SequenceItem.vue';
import AddTypeButton from './AddTypeButton.vue';
import ControlSequence from './controlSequence.vue';
import JumpToRunningButton from './JumpToRunningButton.vue';
import SequenceViewSwitch from './SequenceViewSwitch.vue';
import SequenceSimpleView from './simple/SequenceSimpleView.vue';
import SequenceFlowView from './flow/SequenceFlowView.vue';
import Spinner from '@/components/helpers/Spinner.vue';

const { seqT } = usePlanTerms();
const store = useSequenceV2Store();
const sequenceStore = useSequenceStore();
const settingsStore = useSettingsStore();

const { active: simpleModeActive } = useSimpleMode();
// Older persisted settings have no `sequence` block yet; they get the full view.
const viewMode = computed(() => {
  const mode = settingsStore.sequence?.viewMode;
  return mode === 'simple' || mode === 'flow' ? mode : 'full';
});
const backendStore = apiStore();
const activeGlobal = ref(false);
const activeContainerMap = reactive({});

// The dots tell the areas apart, so they keep their own colors instead of the design tokens.
const DOT_COLORS = ['bg-blue-400', 'bg-green-400', 'bg-orange-400', 'bg-purple-400'];
function containerDot(idx) {
  return DOT_COLORS[idx] ?? 'bg-content-muted';
}

// Restart polling when the backend comes back while this view is mounted:
// a transient connection loss runs clearAllStates(), which stops the poller
// without this view ever unmounting.
watch(
  () => backendStore.isBackendReachable,
  (reachable) => {
    if (reachable && !store.isFetching()) store.startPolling();
  }
);

onMounted(() => store.startPolling());
onUnmounted(() => store.stopPolling());
</script>
