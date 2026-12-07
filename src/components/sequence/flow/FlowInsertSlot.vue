<template>
  <!-- One place where an insert lands. Only rendered while the flow shows its "+" slots. -->
  <button
    type="button"
    class="min-h-touch flex items-center justify-center gap-1.5 rounded-control border border-dashed text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    :class="[MODE_CLASSES[mode], compact ? 'px-3' : 'w-full px-3']"
    :disabled="ctx.busy.value"
    @click="open"
  >
    <PlusIcon class="w-4 h-4 shrink-0" aria-hidden="true" />
    <span class="truncate">{{ $t(`components.sequence.flow.edit.add.${mode}`) }}</span>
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
  // Sized to its label, for the chip row of a block.
  compact: { type: Boolean, default: false },
});

const ctx = useFlowContext();

function open() {
  ctx.openPicker({
    mode: props.mode,
    ownerName: props.ownerName,
    ...insertPoint(props.list, props.ownerId, props.position),
  });
}
</script>
