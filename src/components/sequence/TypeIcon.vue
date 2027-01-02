<template>
  <component
    :is="entry?.icon ?? Squares2X2Icon"
    class="w-4 h-4 shrink-0"
    :class="entry?.color ?? 'text-content-muted'"
    aria-hidden="true"
  />
</template>

<script setup>
// The icon a type has in the sequence, with a neutral one for types that have none.
import { computed } from 'vue';
import { Squares2X2Icon } from '@heroicons/vue/24/outline';
import { typeIcon } from './items/typeIcons';

const props = defineProps({
  type: { type: String, default: '' },
});

const entry = computed(() => typeIcon(props.type));
</script>
