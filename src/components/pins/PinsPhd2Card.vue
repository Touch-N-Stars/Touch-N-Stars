<template>
  <div class="tns-card flex flex-row items-center justify-between gap-3">
    <div class="min-w-0">
      <h3 class="tns-section-title mb-1">{{ $t('plugins.pins.phd2Title') }}</h3>
      <p class="text-content-muted text-sm">
        {{ running ? $t('plugins.pins.phd2Running') : $t('plugins.pins.phd2Stopped') }}
      </p>
    </div>
    <div class="shrink-0">
      <toggleButton
        :status-value="enabled"
        @update:status-value="$emit('toggle', $event)"
        :disabled="disabled"
      />
    </div>
  </div>
</template>

<script setup>
import toggleButton from '@/components/helpers/toggleButton.vue';

defineProps({
  enabled: {
    type: Boolean,
    required: true,
  },
  running: {
    type: Boolean,
    required: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
});

defineEmits(['toggle']);
</script>
