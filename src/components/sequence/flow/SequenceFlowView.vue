<template>
  <div class="flex gap-4 items-start">
    <div class="flex-1 min-w-0 flex flex-col gap-3">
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
      <div v-if="model.globalTriggers.length" class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs text-seq-global">{{ $t('components.sequence.flow.global') }}</span>
        <FlowTriggerChip
          v-for="trigger in model.globalTriggers"
          :key="trigger.Id"
          :trigger="trigger"
          variant="global"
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
      @close="selectedId = null"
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
        />
      </template>
    </Modal>
  </div>
</template>

<script setup>
import { computed, provide, ref, onMounted, onBeforeUnmount } from 'vue';
import { ChevronLeftIcon } from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { allSteps, buildFlowModel, entityName, leafSteps, runningStep } from '@/utils/sequenceFlow';
import Modal from '@/components/helpers/Modal.vue';
import FlowBlock from './FlowBlock.vue';
import FlowDetails from './FlowDetails.vue';
import FlowTriggerChip from './FlowTriggerChip.vue';
import { FLOW_CONTEXT } from './flowContext';

const store = useSequenceV2Store();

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

function enter(id) {
  focusId.value = id;
  selectedId.value = null;
}

provide(FLOW_CONTEXT, { selectedId, select, enter });
// The flow only shows: the item components inside it offer no editor (see ItemShell).
provide('sequenceReadOnly', true);
</script>
