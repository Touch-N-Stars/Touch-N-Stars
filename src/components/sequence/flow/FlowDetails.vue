<template>
  <!-- focusin: an editor field that a phone keyboard would cover scrolls back into view once
       the keyboard has opened and the sheet got smaller. -->
  <div class="flex flex-col gap-3 w-full" @focusin="keepVisible">
    <span
      class="self-start text-xs font-semibold px-2 py-0.5 rounded-full"
      :class="KIND_BADGE[kind]"
    >
      {{ $t(`components.sequence.flow.kind.${kind}`) }}
    </span>

    <!-- The same component the full editor shows: name, summary with the values that matter,
         status and issues - and its editor, open right away, unless the controls are locked.
         Keyed by Id, so an editor never carries its field values over to the next item. -->
    <div class="rounded-control border border-line bg-surface-2 p-2.5">
      <component :is="typeComponent" :key="entity.Id" :item="entity" />
    </div>

    <p class="text-sm text-content-muted">
      {{ $t(`components.sequence.flow.explain.${kind}`) }}
    </p>

    <FlowActions v-if="ctx.editable.value" :entity="entity" :kind="kind" :sheet="sheet" />

    <div v-if="kind !== 'step' && kind !== 'container'" class="flex flex-col gap-1.5">
      <h4 class="tns-label">{{ $t(`components.sequence.flow.scope.${kind}`) }}</h4>
      <p v-if="!scopeSteps.length" class="text-sm text-content-faint">
        {{ $t('components.sequence.emptyContainer') }}
      </p>
      <div v-else class="flex flex-wrap gap-1.5">
        <span
          v-for="step in shownSteps"
          :key="step.Id"
          class="text-xs px-2 py-1 rounded-md border border-line bg-surface-2 text-content"
          :class="step.Status === 'DISABLED' ? 'opacity-50 line-through' : ''"
        >
          {{ entityName(step) }}
        </span>
        <span v-if="hiddenCount" class="text-xs px-2 py-1 text-content-muted">
          {{ $t('components.sequence.flow.moreSteps', { n: hiddenCount }) }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, provide } from 'vue';
import { ITEM_COMPONENTS, GenericItem } from '../items/index.js';
import { entityName } from '@/utils/sequenceFlow';
import FlowActions from './FlowActions.vue';
import { useFlowContext } from './flowContext';

// A long sequence reaches hundreds of steps; the list stays readable on a phone.
const MAX_SCOPE_STEPS = 40;

const KIND_BADGE = {
  step: 'bg-accent/15 text-accent',
  container: 'bg-surface-3 text-content',
  trigger: 'bg-seq-trigger/15 text-seq-trigger',
  condition: 'bg-seq-condition/15 text-seq-condition',
  global: 'bg-seq-global/20 text-seq-global',
};

const props = defineProps({
  entity: { type: Object, required: true },
  kind: { type: String, required: true },
  // The steps a trigger or condition reaches; ignored for a step.
  scopeSteps: { type: Array, default: () => [] },
  // Phone: pickers opened from here dock to the bottom as well.
  sheet: { type: Boolean, default: false },
});

const ctx = useFlowContext();
// The rows of the flow stay summaries; here the item's editor is offered while the controls
// are unlocked (see ItemShell).
provide(
  'sequenceReadOnly',
  computed(() => !ctx.editable.value)
);
provide('sequenceEditorOpen', true);

// Long enough for the keyboard to finish opening on Android and iOS.
const KEYBOARD_SETTLE_MS = 350;
function keepVisible(event) {
  const field = event.target;
  if (!field?.matches?.('input, textarea, select')) return;
  setTimeout(() => field.scrollIntoView?.({ block: 'nearest' }), KEYBOARD_SETTLE_MS);
}

const typeComponent = computed(() => ITEM_COMPONENTS[props.entity.FullTypeName] ?? GenericItem);
const shownSteps = computed(() => props.scopeSteps.slice(0, MAX_SCOPE_STEPS));
const hiddenCount = computed(() => Math.max(0, props.scopeSteps.length - MAX_SCOPE_STEPS));
</script>
