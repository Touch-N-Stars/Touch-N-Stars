<template>
  <div class="min-w-0">
    <p class="text-sm font-medium text-content break-words">{{ port.Name }}</p>
    <!-- Many drivers repeat the name here -->
    <p
      v-if="port.Description && port.Description !== port.Name"
      class="mt-0.5 text-xs text-content-muted break-words"
    >
      {{ port.Description }}
    </p>
  </div>
</template>

<script setup>
defineProps({ port: { type: Object, required: true } });
</script>
