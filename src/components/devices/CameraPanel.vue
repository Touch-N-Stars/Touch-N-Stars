<template>
  <infoCamera>
    <settingsCameraCooler
      v-if="store.cameraInfo.CanSetTemperature || store.cameraInfo.HasDewHeater"
      compact
    />
    <CameraDefaults class="mt-4 border-t border-line pt-3" />
  </infoCamera>
</template>

<script setup>
import CameraDefaults from '@/components/camera/CameraDefaults.vue';
import infoCamera from '@/components/camera/infoCamera.vue';
import settingsCameraCooler from '@/components/camera/settingsCameraCooler.vue';
import { apiStore } from '@/store/store';

const store = apiStore();
</script>
