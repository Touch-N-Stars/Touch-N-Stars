<template>
  <!-- What is moved by hand while watching the picture; opens CaptureDevicePanel -->
  <div class="flex flex-col gap-2">
    <button
      v-for="device in devices"
      :key="device.id"
      type="button"
      class="flex h-14 w-18 flex-col items-center justify-center gap-0.5 rounded-lg shadow-lg transition-colors"
      :class="
        active === device.id
          ? 'bg-accent-action text-white'
          : 'bg-surface-1/90 text-content hover:bg-surface-2'
      "
      :aria-expanded="active === device.id"
      :data-testid="`capture-${device.id}`"
      @click="active = active === device.id ? '' : device.id"
    >
      <component :is="device.icon" class="h-6 w-6 shrink-0" />
      <span class="max-w-full text-center text-[0.6875rem] font-medium leading-tight">
        {{ $t(device.labelKey) }}
      </span>
    </button>
  </div>
</template>

<script setup>
defineProps({
  // [{ id, icon, labelKey }]
  devices: { type: Array, required: true },
});
// The id of the open panel, '' for none
const active = defineModel('active', { type: String, default: '' });
</script>
