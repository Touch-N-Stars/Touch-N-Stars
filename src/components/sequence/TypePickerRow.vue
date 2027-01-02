<template>
  <button
    type="button"
    class="min-h-touch flex items-center gap-2.5 w-full px-2 py-1.5 text-left text-sm text-content hover:bg-surface-2 rounded-control"
  >
    <TypeIcon :type="type.FullTypeName" />
    <span class="flex-1 min-w-0">
      <span class="block wrap-break-word">{{ type.Name }}</span>
      <span v-if="type.Description" class="text-xs text-content-faint line-clamp-2">{{
        type.Description
      }}</span>
    </span>
    <span
      v-if="note || generic"
      class="shrink-0 max-w-24 flex flex-col items-end gap-0.5 text-right text-xs text-content-faint"
    >
      <span v-if="note" class="line-clamp-2">{{ note }}</span>
      <span v-if="generic">{{ $t('components.sequence.items.generic') }}</span>
    </span>
  </button>
</template>

<script setup>
import TypeIcon from './TypeIcon.vue';

defineProps({
  type: { type: Object, required: true },
  // Small text at the end of the row, e.g. the group of a search result.
  note: { type: String, default: '' },
  // Edited through the generic form.
  generic: { type: Boolean, default: false },
});
</script>
