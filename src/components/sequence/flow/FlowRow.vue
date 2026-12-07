<template>
  <!-- A div with role=button, not a <button>: the item component inside brings its own
       buttons (the issues badge), and buttons must not nest. -->
  <div
    role="button"
    tabindex="0"
    :data-flow-id="entity.Id"
    class="relative flex items-center gap-2 rounded-control min-h-touch py-1.5 pr-2 cursor-pointer transition-colors"
    :class="[rowClass, kind === 'step' ? 'pl-8' : 'pl-3']"
    :aria-pressed="selected"
    @click="select"
    @keydown.enter.prevent="select"
    @keydown.space.prevent="select"
  >
    <template v-if="kind === 'step'">
      <!-- The flow line and the status dot on it -->
      <span
        v-if="line"
        aria-hidden="true"
        class="absolute left-[13px] top-0 bottom-0 w-0.5 bg-line-strong"
      />
      <span
        aria-hidden="true"
        class="absolute left-[7px] top-1/2 -mt-[7px] w-3.5 h-3.5 rounded-full border-2"
        :class="dotClass"
      />
    </template>
    <ArrowPathIcon v-else class="w-5 h-5 shrink-0 text-seq-condition" aria-hidden="true" />
    <component :is="typeComponent" :item="entity" class="flex-1 min-w-0" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import { ITEM_COMPONENTS, GenericItem } from '../items/index.js';
import { displayStatus } from '@/utils/sequenceStatus';
import { useFlowContext } from './flowContext';

const props = defineProps({
  entity: { type: Object, required: true },
  // 'step' draws a node on the flow line, 'condition' the line at the end of a block.
  kind: { type: String, default: 'step' },
  // The container whose steps a condition applies to.
  ownerId: { type: String, default: null },
  // The line linking a step to the one before and after it; off in a parallel lane, where
  // nothing comes before or after.
  line: { type: Boolean, default: true },
});

const ctx = useFlowContext();
const typeComponent = computed(() => ITEM_COMPONENTS[props.entity.FullTypeName] ?? GenericItem);
const status = computed(() => displayStatus(props.entity));
const selected = computed(() => ctx.selectedId.value === props.entity.Id);

const dotClass = computed(() => {
  switch (status.value) {
    case 'RUNNING':
      return 'bg-accent border-accent animate-pulse motion-reduce:animate-none';
    case 'FINISHED':
      return 'bg-status-ok border-status-ok';
    case 'FAILED':
      return 'bg-status-danger border-status-danger';
    default:
      return 'bg-ground border-content-faint';
  }
});

// While a trigger is selected, the steps it reaches light up in its color and the others
// fade, so its reach reads straight off the flow. null when no trigger is selected.
const SCOPE_BG = { trigger: 'bg-seq-trigger/15', global: 'bg-seq-global/15' };
const reach = computed(() => {
  const scope = ctx.scope.value;
  if (!scope || props.kind !== 'step') return null;
  return scope.ids.has(props.entity.Id) ? 'in' : 'out';
});

const rowClass = computed(() => {
  const classes = [];
  if (props.kind === 'condition') {
    classes.push('border', selected.value ? 'border-seq-condition' : 'border-seq-condition/40');
    classes.push(selected.value ? 'bg-seq-condition/15' : 'bg-seq-condition/5');
  } else if (selected.value) classes.push('bg-accent/15');
  else if (reach.value === 'in') classes.push(SCOPE_BG[ctx.scope.value.kind]);
  else if (status.value === 'RUNNING') classes.push('bg-accent/5');
  else classes.push('hover:bg-surface-3/40');
  if (status.value === 'DISABLED' || reach.value === 'out') classes.push('opacity-50');
  return classes;
});

function select() {
  ctx.select(props.entity.Id, props.kind, props.ownerId);
}
</script>
