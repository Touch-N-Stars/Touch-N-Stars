<template>
  <div class="flex gap-4 items-start">
    <div class="flex-1 min-w-0 flex flex-col gap-3">
      <!-- Global triggers apply to the whole sequence -->
      <div
        v-if="model.globalTriggers.length || addGlobal"
        class="flex flex-wrap items-center gap-1.5"
      >
        <span class="text-xs text-seq-global">{{ $t('components.sequence.flow.global') }}</span>
        <template v-for="(trigger, idx) in model.globalTriggers" :key="trigger.Id">
          <FlowTriggerChip :trigger="trigger" variant="global" />
          <FlowInsertSlot
            v-if="editable && selectedId === trigger.Id"
            mode="global"
            compact
            :list="model.globalTriggers"
            :ownerId="store.data[0].Id"
            :position="idx + 1"
          />
        </template>
        <FlowInsertSlot
          v-if="addGlobal"
          mode="global"
          compact
          :list="model.globalTriggers"
          :ownerId="store.data[0].Id"
          :position="model.globalTriggers.length"
        />
      </div>

      <div class="flex gap-2">
        <span
          v-if="model.globalTriggers.length"
          aria-hidden="true"
          class="w-1 shrink-0 rounded-full transition-colors"
          :class="selection?.kind === 'global' ? 'bg-seq-global' : 'bg-seq-global/50'"
        />
        <div class="flex-1 min-w-0 flex flex-col">
          <template v-for="(block, idx) in model.blocks" :key="block.id">
            <!-- Start, then the targets, then the end -->
            <FlowArrow v-if="idx > 0" class="mt-1" />
            <FlowBlock :block="block" />
          </template>
        </div>
      </div>
      <!-- Room to scroll the last steps out from under the folded-down sheet -->
      <div v-if="showBar" class="h-20" aria-hidden="true" />
    </div>

    <!-- Tablet: the detail panel stays beside the flow -->
    <aside
      v-if="wide"
      class="w-80 shrink-0 sticky top-4 max-h-[calc(100vh-8rem)] overflow-y-auto rounded-card border border-line bg-surface-1 p-4"
    >
      <!-- Drops the selection; the panel then falls back to the running step or the hint -->
      <button
        v-if="selection"
        type="button"
        class="float-right -mt-2 -mr-2 ml-2 w-touch h-touch flex items-center justify-center rounded text-content-muted hover:text-content"
        :aria-label="$t('common.close')"
        :title="$t('common.close')"
        @click="clearSelection"
      >
        <XMarkIcon class="w-5 h-5" />
      </button>
      <FlowDetails
        v-if="panelSelection"
        :entity="panelSelection.entity"
        :kind="panelSelection.kind"
        :scopeSteps="panelSelection.scopeSteps"
      />
      <p v-else class="text-sm text-content-muted">
        {{ $t('components.sequence.flow.emptyPanel') }}
      </p>
    </aside>

    <!-- Phone: the same details as a sheet from the bottom -->
    <Modal
      :show="!wide && sheetOpen && !!selection && !sheetCollapsed"
      sheet
      maxWidth="max-w-none"
      bodyMaxHeight="max-h-[50vh]"
      :title="selection ? entityName(selection.entity) : ''"
      @close="clearSelection"
    >
      <template #header>
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <FlowKindBadge v-if="selection" :kind="selection.kind" />
          <h2 class="flex-1 min-w-0 text-lg font-bold truncate">
            {{ selection ? entityName(selection.entity) : '' }}
          </h2>
          <!-- Folds the sheet down to its title bar: the flow is free again for the steps and
               their "+". Remembered on this device. -->
          <button
            type="button"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded text-content-muted hover:text-content hover:bg-surface-3"
            :aria-label="$t('components.sequence.flow.collapse')"
            :title="$t('components.sequence.flow.collapse')"
            @click="settingsStore.setFlowSheetCollapsed(true)"
          >
            <ChevronDownIcon class="w-5 h-5" />
          </button>
        </div>
      </template>
      <template #body>
        <FlowDetails
          v-if="selection"
          :entity="selection.entity"
          :kind="selection.kind"
          :scopeSteps="selection.scopeSteps"
          sheet
          :showKind="false"
        />
      </template>
    </Modal>

    <FlowSheetBar
      v-if="showBar"
      :kind="selection.kind"
      :name="entityName(selection.entity)"
      @expand="settingsStore.setFlowSheetCollapsed(false)"
      @close="clearSelection"
    />

    <FlowTypePicker
      :show="!!picker"
      :mode="picker?.mode ?? 'item'"
      :ownerName="picker?.ownerName ?? ''"
      :sheet="!wide"
      @close="picker = null"
      @pick="add"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, provide, ref, onMounted, onBeforeUnmount } from 'vue';
import { ChevronDownIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  allSteps,
  buildFlowModel,
  collectIds,
  entityName,
  findCreated,
  leafSteps,
  runningStep,
} from '@/utils/sequenceFlow';
import { DSO_CONTAINER_TYPE } from '@/utils/sequenceTargets';
import Modal from '@/components/helpers/Modal.vue';
import FlowArrow from './FlowArrow.vue';
import FlowBlock from './FlowBlock.vue';
import FlowDetails from './FlowDetails.vue';
import FlowInsertSlot from './FlowInsertSlot.vue';
import FlowKindBadge from './FlowKindBadge.vue';
import FlowSheetBar from './FlowSheetBar.vue';
import FlowTriggerChip from './FlowTriggerChip.vue';
import FlowTypePicker from './FlowTypePicker.vue';
import { FLOW_CONTEXT } from './flowContext';

const store = useSequenceV2Store();
const sequenceStore = useSequenceStore();

// A tablet keeps the details beside the flow; a phone shows them as a sheet.
const wide = ref(false);
let wideQuery = null;
const onWideChange = (e) => (wide.value = e.matches);
onMounted(() => {
  wideQuery = window.matchMedia('(min-width: 768px)');
  wide.value = wideQuery.matches;
  wideQuery.addEventListener('change', onWideChange);
});
onBeforeUnmount(() => wideQuery?.removeEventListener('change', onWideChange));

// Local view state only: a selection that no longer exists after a reload of the sequence
// (or an instance switch) simply falls back to no selection.
const selectedId = ref(null);
const selectedKind = ref(null);
const selectedOwnerId = ref(null);

const model = computed(() => buildFlowModel(store.data));

function scopeFor(kind, ownerId) {
  if (kind === 'global') return allSteps(store.data);
  if (kind === 'trigger' || kind === 'condition') return leafSteps(store.findById(ownerId));
  return [];
}

// Resolved from the store on every poll, so the panel shows live values and status.
const selection = computed(() => {
  if (!selectedId.value) return null;
  const entity = store.findById(selectedId.value);
  if (!entity) return null;
  return {
    entity,
    kind: selectedKind.value,
    scopeSteps: scopeFor(selectedKind.value, selectedOwnerId.value),
  };
});

// The tablet panel is never empty while the sequence runs: it shows the running step.
const panelSelection = computed(() => {
  if (selection.value) return selection.value;
  const step = runningStep(store.data);
  return step ? { entity: step, kind: 'step', scopeSteps: [] } : null;
});

// Phone: the open sheet covers the flow with its backdrop. Folded down it is only its title
// bar, without one, so steps and their "+" stay tappable while the bar follows the selection;
// the choice is kept on this device. Closing either drops the selection.
const settingsStore = useSettingsStore();
const sheetCollapsed = computed(() => !!settingsStore.sequence?.flowSheetCollapsed);
const showBar = computed(
  () => !wide.value && sheetOpen.value && !!selection.value && sheetCollapsed.value
);
const sheetOpen = ref(false);

function select(id, kind, ownerId = null) {
  // Tablet: a second tap on the selected entity drops the selection. The phone keeps it -
  // there the tap brings the folded or closed sheet back.
  if (wide.value && selectedId.value === id) {
    clearSelection();
    return;
  }
  selectedId.value = id;
  selectedKind.value = kind;
  selectedOwnerId.value = ownerId;
  sheetOpen.value = true;
}

function clearSelection() {
  selectedId.value = null;
  sheetOpen.value = false;
}

// After an edit moved or created `id`: scroll it into view, where the user sees it land.
async function reveal(id) {
  await nextTick();
  const el = document.querySelector(`[data-flow-id="${CSS.escape(id)}"]`);
  el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// Editing follows the control lock of the floating bar, like the full editor.
const editable = computed(() => !sequenceStore.sequenceControlsLocked);
const busy = ref(false);
// Like an empty container, a sequence without global triggers has nothing to select for an
// insert; with one or more, the selected global trigger takes the next behind it.
const addGlobal = computed(
  () => editable.value && !!store.data[0]?.Id && !model.value.globalTriggers.length
);

// The insert waiting for its type: { mode, targetId, insertAfter, ownerName }.
const picker = ref(null);

function openPicker(request) {
  if (busy.value || !editable.value) return;
  // A target is always the same container type; it needs no picker.
  if (request.mode === 'target') {
    add({ FullTypeName: DSO_CONTAINER_TYPE }, request);
    return;
  }
  picker.value = request;
}

const ADD_ACTIONS = {
  item: 'addItem',
  target: 'addItem',
  trigger: 'addTrigger',
  global: 'addTrigger',
  condition: 'addCondition',
};

// Adds the type at the waiting insert and opens the new entity in the panel. A rejected or
// failed add was reported by the store; the flow then shows the tree NINA has.
async function add(type, request = picker.value) {
  picker.value = null;
  if (!request || busy.value) return;
  busy.value = true;
  try {
    const known = collectIds(store.data);
    const action = ADD_ACTIONS[request.mode];
    const ok = await store[action](request.targetId, type.FullTypeName, request.insertAfter);
    if (!ok) return;
    const created = findCreated(store.data, known);
    if (!created) return;
    select(created.entity.Id, created.kind, created.ownerId);
    reveal(created.entity.Id);
  } finally {
    busy.value = false;
  }
}

// The steps the selected trigger (or global trigger) reaches, for the rows to light up.
const scope = computed(() => {
  const current = selection.value;
  if (!current || (current.kind !== 'trigger' && current.kind !== 'global')) return null;
  return { kind: current.kind, ids: new Set(current.scopeSteps.map((step) => step.Id)) };
});

provide(FLOW_CONTEXT, {
  selectedId,
  scope,
  select,
  clearSelection,
  reveal,
  editable,
  busy,
  openPicker,
});
// The rows only show: the item components inside them offer no editor (see ItemShell). The
// detail panel provides its own value and offers the editor there.
provide('sequenceReadOnly', true);
</script>
