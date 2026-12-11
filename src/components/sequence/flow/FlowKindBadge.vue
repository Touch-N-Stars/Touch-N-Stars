<template>
  <span class="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full" :class="KIND_BADGE[kind]">
    {{ $t(`components.sequence.flow.kind.${kind}`) }}
  </span>
</template>

<script setup>
// The kind of the selected entity, in the color the flow draws that kind with.
const KIND_BADGE = {
  step: 'bg-accent/15 text-accent',
  container: 'bg-surface-3 text-content',
  trigger: 'bg-seq-trigger/15 text-seq-trigger',
  condition: 'bg-seq-condition/15 text-seq-condition',
  global: 'bg-seq-global/20 text-seq-global',
};

defineProps({
  kind: { type: String, required: true },
});
</script>
