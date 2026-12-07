<template>
  <button
    type="button"
    class="min-h-9 px-3 rounded-full border text-xs flex items-center gap-1.5 transition-colors"
    :class="chipClass"
    :aria-pressed="selected"
    @click="ctx.select(trigger.Id, variant === 'global' ? 'global' : 'trigger', ownerId)"
  >
    <BoltIcon class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
    <span class="truncate max-w-56">
      {{
        variant === 'inherited'
          ? $t('components.sequence.flow.inherited', { name: entityName(trigger) })
          : entityName(trigger)
      }}
    </span>
  </button>
</template>

<script setup>
import { computed } from 'vue';
import { BoltIcon } from '@heroicons/vue/24/outline';
import { entityName } from '@/utils/sequenceFlow';
import { useFlowContext } from './flowContext';

const props = defineProps({
  trigger: { type: Object, required: true },
  // 'trigger' of the block itself, 'inherited' from a block around it, 'global' of the sequence.
  variant: { type: String, default: 'trigger' },
  ownerId: { type: String, default: null },
});

const ctx = useFlowContext();
const selected = computed(() => ctx.selectedId.value === props.trigger.Id);

const chipClass = computed(() => {
  const global = props.variant === 'global';
  const classes = [
    global ? 'text-seq-global' : 'text-seq-trigger',
    props.variant === 'inherited' ? 'border-dashed' : '',
  ];
  if (selected.value) {
    classes.push(
      global ? 'border-seq-global bg-seq-global/25' : 'border-seq-trigger bg-seq-trigger/25'
    );
  } else {
    classes.push(global ? 'border-seq-global/60' : 'border-seq-trigger/60');
  }
  // A trigger that is executing right now stands out - the user sees why the steps paused.
  if (props.trigger.Status === 'RUNNING') {
    classes.push(
      'ring-2',
      global ? 'ring-seq-global' : 'ring-seq-trigger',
      'animate-pulse',
      'motion-reduce:animate-none'
    );
  }
  if (props.trigger.Status === 'DISABLED') classes.push('opacity-50 line-through');
  return classes;
});
</script>
