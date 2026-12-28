<template>
  <!-- One place where an insert lands. "line" is the slim marker the flow shows above and below
       the selected step; the labelled button is for empty lists and the chip rows. -->
  <button
    v-if="line"
    type="button"
    class="w-full min-h-touch flex items-center gap-2 px-2 text-accent transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
    :disabled="ctx.busy.value"
    :aria-label="$t(`components.sequence.flow.edit.add.${mode}`)"
    @click="open"
  >
    <span class="flex-1 border-t-2 border-dashed border-accent/50" aria-hidden="true" />
    <span
      class="w-7 h-7 shrink-0 rounded-full border-2 border-accent bg-surface-1 flex items-center justify-center"
      aria-hidden="true"
    >
      <PlusIcon class="w-4 h-4" />
    </span>
    <span class="flex-1 border-t-2 border-dashed border-accent/50" aria-hidden="true" />
  </button>
  <button
    v-else
    type="button"
    class="min-h-touch flex items-center justify-center gap-1.5 rounded-control border border-dashed text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    :class="[MODE_CLASSES[mode], compact ? 'px-3' : 'w-full px-3']"
    :disabled="ctx.busy.value"
    @click="open"
  >
    <PlusIcon class="w-4 h-4 shrink-0" aria-hidden="true" />
    <span class="truncate">{{
      target
        ? $t('components.sequence.simple.addTargetNamed', { name: target.name })
        : $t(`components.sequence.flow.edit.add.${mode}`)
    }}</span>
  </button>
</template>

<script setup>
import { PlusIcon } from '@heroicons/vue/24/outline';
import { insertPoint } from '@/utils/sequenceFlow';
import { useFlowContext } from './flowContext';

const MODE_CLASSES = {
  item: 'border-line-strong text-content-muted hover:bg-surface-3/40 hover:text-content',
  target: 'border-accent/60 text-accent hover:bg-accent/10',
  trigger: 'border-seq-trigger/60 text-seq-trigger hover:bg-seq-trigger/10',
  global: 'border-seq-global/60 text-seq-global hover:bg-seq-global/10',
  condition: 'border-seq-condition/60 text-seq-condition hover:bg-seq-condition/10',
};

const props = defineProps({
  // 'item', 'target', 'trigger', 'global' (a global trigger) or 'condition'
  mode: { type: String, required: true },
  // The list the insert goes into, its owner and the position in it (0..list.length).
  list: { type: Array, default: () => [] },
  ownerId: { type: String, required: true },
  ownerName: { type: String, default: '' },
  position: { type: Number, default: 0 },
  // Mode 'target': the target it starts with, see usePlanTarget(). Null adds an empty one.
  target: { type: Object, default: null },
  // Sized to its label, for the chip row of a block.
  compact: { type: Boolean, default: false },
  // The slim marker without a label, drawn across the flow line.
  line: { type: Boolean, default: false },
});

const ctx = useFlowContext();

function open() {
  ctx.openPicker({
    mode: props.mode,
    ownerName: props.ownerName,
    withPlanTarget: Boolean(props.target),
    ...insertPoint(props.list, props.ownerId, props.position),
  });
}
</script>
