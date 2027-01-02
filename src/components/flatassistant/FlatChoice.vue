<template>
  <!-- One of a few options, as a row of equally wide buttons that wraps before a word breaks -->
  <div role="radiogroup" :aria-label="label" class="flex flex-wrap gap-2">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="radio"
      :aria-checked="modelValue === option.value"
      class="min-h-touch min-w-min max-w-full flex-1 rounded-control border px-2 text-sm font-medium break-words transition-colors"
      :class="
        modelValue === option.value
          ? 'border-accent bg-accent/10 text-content'
          : 'border-line-strong bg-surface-2 text-content-muted'
      "
      @click="$emit('update:modelValue', option.value)"
    >
      {{ option.name }}
    </button>
  </div>
</template>

<script setup>
defineProps({
  modelValue: { type: String, required: true },
  options: { type: Array, required: true },
  label: { type: String, required: true },
});
defineEmits(['update:modelValue']);
</script>
