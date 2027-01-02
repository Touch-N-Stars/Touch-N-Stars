<template>
  <button
    type="button"
    class="min-h-10 max-w-full flex items-center gap-1 px-3 rounded text-xs transition-colors"
    :class="colorClass"
    :disabled="sequenceStore.sequenceControlsLocked"
    @click.stop="setOpen(true)"
  >
    <PlusIcon class="w-4 h-4 shrink-0" aria-hidden="true" />
    <span class="shrink-0">{{ $t(`components.sequence.flow.edit.add.${mode}`) }}</span>
    <span v-if="containerName" class="min-w-0 truncate opacity-60">· {{ containerName }}</span>
  </button>

  <TypePicker
    v-if="open"
    show
    :mode="mode"
    :ownerName="containerName"
    :place="insertPlace(store.data, targetId, insertAfter)"
    @close="setOpen(false)"
    @pick="select"
  />
</template>

<script setup>
import { computed, ref } from 'vue';
import { PlusIcon } from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useSequenceStore } from '@/store/sequenceStore';
import { insertPlace } from '@/utils/sequenceTypes';
import TypePicker from './TypePicker.vue';

const props = defineProps({
  targetId: { type: String, required: true },
  mode: { type: String, required: true }, // 'item' | 'trigger' | 'condition'
  insertAfter: { type: Boolean, default: true },
  containerName: { type: String, default: '' },
});

const emit = defineEmits(['open-change']);

const store = useSequenceV2Store();
const sequenceStore = useSequenceStore();
const open = ref(false);

// Trigger and condition keep the colors of their lists in SequenceItem.
const MODE_COLOR_CLASSES = {
  item: 'text-content-muted hover:text-content hover:bg-surface-3',
  trigger: 'text-cyan-500/70 hover:text-cyan-400 hover:bg-cyan-900/30',
  condition: 'text-amber-500/70 hover:text-amber-400 hover:bg-amber-900/30',
};

const colorClass = computed(() => [
  MODE_COLOR_CLASSES[props.mode] ?? MODE_COLOR_CLASSES.item,
  sequenceStore.sequenceControlsLocked ? 'opacity-40 cursor-not-allowed hover:bg-transparent' : '',
]);

function setOpen(value) {
  if (value && sequenceStore.sequenceControlsLocked) return;
  open.value = value;
  emit('open-change', value);
}

const ADD_ACTIONS = { item: 'addItem', trigger: 'addTrigger', condition: 'addCondition' };

async function select(type) {
  setOpen(false);
  if (sequenceStore.sequenceControlsLocked) return;
  await store[ADD_ACTIONS[props.mode]](props.targetId, type.FullTypeName, props.insertAfter);
}
</script>
