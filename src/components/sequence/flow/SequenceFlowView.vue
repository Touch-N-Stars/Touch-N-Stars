<template>
  <div class="flex gap-4 items-start">
    <div class="flex-1 min-w-0 flex flex-col gap-3">
      <!-- The "+" slots double the height of the flow, so they only show on request -->
      <button
        v-if="editable"
        type="button"
        class="tns-btn-secondary w-auto! self-end flex items-center gap-1.5"
        :class="inserting ? 'border-accent! text-accent!' : ''"
        :aria-pressed="inserting"
        @click="inserting = !inserting"
      >
        <PlusIcon class="w-5 h-5" aria-hidden="true" />
        {{ $t('components.sequence.flow.edit.insertMode') }}
      </button>

      <!-- Breadcrumb when a nested container is open as its own level -->
      <nav
        v-if="model.focused"
        class="flex flex-wrap items-center gap-1.5 text-sm text-content-muted"
        :aria-label="$t('components.sequence.flow.levels')"
      >
        <button
          type="button"
          class="tns-btn-secondary w-auto! min-h-touch px-3! flex items-center gap-1"
          @click="enter(null)"
        >
          <ChevronLeftIcon class="w-4 h-4" aria-hidden="true" />
          {{ $t('components.sequence.flow.root') }}
        </button>
        <template v-for="(crumb, idx) in model.breadcrumb" :key="crumb.id">
          <span aria-hidden="true">›</span>
          <span v-if="idx === model.breadcrumb.length - 1" class="font-semibold text-content">
            {{ crumb.name }}
          </span>
          <!-- The areas (Start / Targets / End) are no level of their own -->
          <span v-else-if="idx === 0">{{ crumb.name }}</span>
          <button
            v-else
            type="button"
            class="min-h-touch px-1 underline-offset-2 hover:underline"
            @click="enter(crumb.id)"
          >
            {{ crumb.name }}
          </button>
        </template>
      </nav>

      <!-- Global triggers apply on every level -->
      <div
        v-if="model.globalTriggers.length || addGlobal"
        class="flex flex-wrap items-center gap-1.5"
      >
        <span class="text-xs text-seq-global">{{ $t('components.sequence.flow.global') }}</span>
        <FlowTriggerChip
          v-for="trigger in model.globalTriggers"
          :key="trigger.Id"
          :trigger="trigger"
          variant="global"
        />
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
        <div class="flex-1 min-w-0 flex flex-col gap-2">
          <FlowBlock
            v-for="block in model.blocks"
            :key="block.id"
            :block="block"
            :inherited="model.focused ? model.inheritedTriggers : []"
          />
        </div>
      </div>
    </div>

    <!-- Tablet: the detail panel stays beside the flow -->
    <aside
      v-if="wide"
      class="w-80 shrink-0 sticky top-4 max-h-[calc(100vh-8rem)] overflow-y-auto rounded-card border border-line bg-surface-1 p-4"
    >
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
      :show="!wide && !!selection"
      sheet
      maxWidth="max-w-none"
      bodyMaxHeight="max-h-[60vh]"
      :title="selection ? entityName(selection.entity) : ''"
      @close="clearSelection"
    >
      <template #header>
        <h2 class="text-lg font-bold truncate">
          {{ selection ? entityName(selection.entity) : '' }}
        </h2>
      </template>
      <template #body>
        <FlowDetails
          v-if="selection"
          :entity="selection.entity"
          :kind="selection.kind"
          :scopeSteps="selection.scopeSteps"
          sheet
        />
      </template>
    </Modal>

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
import { computed, provide, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { ChevronLeftIcon, PlusIcon } from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useSequenceStore } from '@/store/sequenceStore';
import {
  allSteps,
  buildFlowModel,
  collectIds,
  entityName,
  findCreated,
  isArea,
  isShown,
  leafSteps,
  locateEntity,
  runningStep,
} from '@/utils/sequenceFlow';
import { DSO_CONTAINER_TYPE } from '@/utils/sequenceTargets';
import Modal from '@/components/helpers/Modal.vue';
import FlowBlock from './FlowBlock.vue';
import FlowDetails from './FlowDetails.vue';
import FlowInsertSlot from './FlowInsertSlot.vue';
import FlowTriggerChip from './FlowTriggerChip.vue';
import FlowTypePicker from './FlowTypePicker.vue';
import { FLOW_CONTEXT } from './flowContext';

const store = useSequenceV2Store();
const sequenceStore = useSequenceStore();

// A tablet opens one more nesting level in place and keeps the details beside the flow.
const wide = ref(false);
let wideQuery = null;
const onWideChange = (e) => (wide.value = e.matches);
onMounted(() => {
  wideQuery = window.matchMedia('(min-width: 768px)');
  wide.value = wideQuery.matches;
  wideQuery.addEventListener('change', onWideChange);
});
onBeforeUnmount(() => wideQuery?.removeEventListener('change', onWideChange));

// Local view state only: a focus or selection that no longer exists after a reload of the
// sequence (or an instance switch) simply falls back to the root and to no selection.
const focusId = ref(null);
const selectedId = ref(null);
const selectedKind = ref(null);
const selectedOwnerId = ref(null);

const model = computed(() =>
  buildFlowModel(store.data, { focusId: focusId.value, inlineDepth: wide.value ? 2 : 1 })
);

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

function select(id, kind, ownerId = null) {
  selectedId.value = id;
  selectedKind.value = kind;
  selectedOwnerId.value = ownerId;
}

function clearSelection() {
  selectedId.value = null;
}

function enter(id) {
  focusId.value = id;
  selectedId.value = null;
}

// After an edit moved or created `id`: if the level shown hides it in a card (or it moved out
// of the focused container), open the level that shows it, keeping the selection.
function reveal(id) {
  if (isShown(model.value, id)) return;
  const owner = locateEntity(store.data, id)?.owner;
  focusId.value = owner && !isArea(store.data, owner.Id) ? owner.Id : null;
}

// Editing follows the control lock of the floating bar, like the full editor.
const editable = computed(() => !sequenceStore.sequenceControlsLocked);
const busy = ref(false);
// An empty sequence has nothing to tap, so the "+" slots show by themselves - after
// "Clear all" the flow is where the new sequence is built.
const inserting = ref(false);
watch(
  () => store.loaded && allSteps(store.data).length === 0,
  (empty) => {
    if (empty) inserting.value = true;
  },
  { immediate: true }
);
const addGlobal = computed(() => editable.value && inserting.value && !!store.data[0]?.Id);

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

provide(FLOW_CONTEXT, {
  selectedId,
  select,
  clearSelection,
  enter,
  reveal,
  editable,
  inserting,
  busy,
  openPicker,
});
// The rows only show: the item components inside them offer no editor (see ItemShell). The
// detail panel provides its own value and offers the editor there.
provide('sequenceReadOnly', true);
</script>
