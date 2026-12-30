<template>
  <!-- Which camera the built-in guider looks through, asked once per profile -->
  <div class="flex flex-col gap-2">
    <label for="simple-mode-guide-camera" class="text-xs text-status-warn">
      {{ $t('components.simpleMode.steps.guide.chooseCamera') }}
    </label>
    <select
      id="simple-mode-guide-camera"
      class="tns-select"
      :disabled="busy || cameras.length === 0"
      :value="''"
      :data-testid="lead && cameras.length ? 'main-action' : undefined"
      @change="$emit('choose', $event.target.value)"
    >
      <option value="" disabled>
        {{
          cameras.length
            ? $t('components.simpleMode.steps.guide.chooseCameraAction')
            : $t('components.simpleMode.steps.guide.noGuideCamera')
        }}
      </option>
      <option v-for="camera in cameras" :key="camera.id" :value="camera.id">
        {{ camera.name }}
      </option>
    </select>
    <SimpleActionButton
      v-if="cameras.length === 0"
      :lead="lead"
      :action="{ label: $t('components.simpleMode.more.equipment'), to: '/equipment' }"
    />
  </div>
</template>

<script setup>
import SimpleActionButton from '@/components/simpleMode/SimpleActionButton.vue';

defineProps({
  /** { id, name }[] */
  cameras: { type: Array, required: true },
  busy: { type: Boolean, default: false },
  // Shown as the page's main action, see SimpleActionButton.vue
  lead: { type: Boolean, default: false },
});
defineEmits(['choose']);
</script>
