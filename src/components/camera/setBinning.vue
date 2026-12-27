<template>
  <div
    class="flex items-center justify-between w-full border border-line-strong p-1 md:p-2 rounded-control"
  >
    <label for="binning" class="text-xs md:text-sm text-content font-medium">
      {{ $t('components.camera.binning_mode') }}
    </label>
    <select
      @change="setBinnig"
      id="binning"
      v-model="cameraStore.binningMode"
      class="tns-select w-20 md:w-28"
    >
      <option v-for="mode in store.cameraInfo.BinningModes" :key="mode.Name" :value="mode.Name">
        {{ mode.Name }}
      </option>
    </select>
  </div>
</template>

<script setup>
import { onMounted } from 'vue';
import { apiStore } from '@/store/store';
import { useCameraStore } from '@/store/cameraStore';
import apiService from '@/services/apiService';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { setCameraBinning } from '@/utils/cameraBinning';

const store = apiStore();
const cameraStore = useCameraStore();

onMounted(() => {
  initializeBinningMode();
});

// The mode to go back to when the camera refuses another one
let lastMode = cameraStore.binningMode;

const initializeBinningMode = () => {
  const { BinX = 1, BinY = 1, BinningModes } = store.cameraInfo;
  const mode = `${BinX}x${BinY}`;
  // While the driver changes one axis after the other it reports modes that do not exist
  if (BinningModes?.length && !BinningModes.some(({ Name }) => Name === mode)) return;
  cameraStore.binningMode = mode;
  lastMode = mode;
};

async function setBinnig() {
  console.log('Set binning to: ', cameraStore.binningMode);
  try {
    const cameraResponse = await setCameraBinning(cameraStore.binningMode);
    console.log('[setBinning Camera] ', cameraResponse);
    if (reportBackendRefusal(cameraResponse, 'components.backendErrors.binning')) {
      cameraStore.binningMode = lastMode;
      return;
    }
    // Canceled by the app itself: nobody knows whether it got there
    if (cameraResponse?.Success === false) return;
    lastMode = cameraStore.binningMode;
    const [binX, binY] = cameraStore.binningMode.split('x').map(Number);
    const profileX = await apiService.profileChangeValue('CameraSettings-BinningX', binX);
    console.log('[setBinning Profile BinningX] ', profileX);
    const profileY = await apiService.profileChangeValue('CameraSettings-BinningY', binY);
    console.log('[setBinning Profile BinningY] ', profileY);
  } catch (error) {
    console.log('[setBinning] Error while setting binning', error);
  }
}
</script>
