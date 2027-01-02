<template>
  <div class="relative">
    <MagnifyingGlassIcon
      class="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-content-faint"
    />
    <input
      :value="modelValue"
      type="search"
      class="tns-input pl-10!"
      :placeholder="label"
      :aria-label="label"
      @input="$emit('update:modelValue', $event.target.value)"
    />
  </div>
</template>

<script setup>
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline';

defineProps({
  modelValue: { type: String, required: true },
  label: { type: String, required: true },
});
defineEmits(['update:modelValue']);
</script>
