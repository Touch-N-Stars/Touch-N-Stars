<template>
  <div class="container flex items-center justify-center">
    <div class="container max-w-md">
      <h5 class="text-xl font-bold text-white mb-4">{{ $t('components.slewAndCenter.title') }}</h5>

      <div v-if="!hasSkyAtlasSource" class="flex justify-center items-center pb-2">
        <div class="w-full p-4 bg-status-danger/10 border border-status-danger/30 rounded-lg">
          <p class="text-status-danger text-center font-medium">
            {{ $t('components.slewAndCenter.LastSelectedImageSource_wrong') }}
          </p>
        </div>
      </div>
      <div v-else>
        <div
          class="flex flex-row justify-center items-center space-x-4 p-2 rounded-lg"
          :class="{ 'glow-green': source === 'raDec' }"
        >
          <p class="w-24">{{ $t('components.slewAndCenter.ra') }}</p>
          <input
            type="text"
            v-model="ra"
            data-testid="manual-ra"
            @blur="commitRaDec('ra')"
            @keyup.enter="commitRaDec('ra')"
            class="tns-input w-full"
            :placeholder="$t('components.slewAndCenter.ra_placeholder')"
          />
          <p class="w-24">{{ $t('components.slewAndCenter.dec') }}</p>
          <input
            type="text"
            v-model="dec"
            data-testid="manual-dec"
            @blur="commitRaDec('dec')"
            @keyup.enter="commitRaDec('dec')"
            class="tns-input w-full"
            :placeholder="$t('components.slewAndCenter.dec_placeholder')"
          />
        </div>
        <div
          class="flex flex-row justify-center items-center space-x-4 p-2 rounded-lg"
          :class="{ 'glow-green': source === 'altAz' }"
        >
          <p class="w-24">{{ $t('components.slewAndCenter.alt') }}</p>
          <input
            type="text"
            v-model="alt"
            data-testid="manual-alt"
            @focus="isEditingAltAz = true"
            @blur="leaveAltAz('alt')"
            @keyup.enter="commitAltAz('alt')"
            class="tns-input w-full"
            placeholder="12.456"
          />
          <p class="w-24">{{ $t('components.slewAndCenter.az') }}</p>
          <input
            type="text"
            v-model="az"
            data-testid="manual-az"
            @focus="isEditingAltAz = true"
            @blur="leaveAltAz('az')"
            @keyup.enter="commitAltAz('az')"
            class="tns-input w-full"
            placeholder="123.456"
          />
        </div>
        <div class="w-full">
          <ButtonSlewCenterRotate
            class="w-full"
            :raAngle="framingStore.RAangle"
            :decAngle="framingStore.DECangle"
            :disabled="!framingStore.hasPosition"
          />
        </div>
        <div class="w-full">
          <setSequenceTarget class="mt-3" :disabled="!framingStore.hasPosition" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, computed } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { useI18n } from 'vue-i18n';
import { useBackgroundAwarePolling } from '@/utils/appLifecycle';
import { useManualCoordinates } from '@/composables/useManualCoordinates';
import setSequenceTarget from '@/components/framing/setSequenceTarget.vue';
import ButtonSlewCenterRotate from '../mount/ButtonSlewCenterRotate.vue';

const { t } = useI18n();
const store = apiStore();
const framingStore = useFramingStore();
const {
  fields: { ra, dec, alt, az },
  source,
  isEditingAltAz,
  commitRaDec,
  commitAltAz,
  showAltAz,
} = useManualCoordinates();
const Info = ref(null);
const hasSkyAtlasSource = computed(
  () => store.profileInfo?.FramingAssistantSettings?.LastSelectedImageSource === 'SKYATLAS'
);

function leaveAltAz(field) {
  commitAltAz(field);
  isEditingAltAz.value = false;
}

async function fetchInfo() {
  try {
    const response = await apiService.framingAction('info');
    if (response.Success) {
      Info.value = response.Response;
    } else {
      console.error(t('components.slewAndCenter.errors.apiResponseError'), response.Error);
    }
  } catch (error) {
    console.error(t('components.slewAndCenter.errors.mountInfoError'), error);
  }
}

// Always active while this component is mounted, but pausing while the app is
// backgrounded (see src/utils/appLifecycle.js) instead of polling indefinitely.
const isActive = ref(true);

useBackgroundAwarePolling(fetchInfo, 1000, isActive, { immediate: true });
useBackgroundAwarePolling(showAltAz, 1000, isActive, { immediate: true });

onMounted(async () => {
  if (!hasSkyAtlasSource.value && store.isPINS) {
    await apiService.profileChangeValue(
      'FramingAssistantSettings-LastSelectedImageSource',
      'SKYATLAS'
    );
    console.log('[SlewAndCenter] LastSelectedImageSource set to SKYATLAS');
  }
});

onBeforeUnmount(() => {
  isActive.value = false;
});
</script>

<style scoped>
.loader {
  border: 2px solid #f3f3f3;
  border-top: 2px solid #3498db;
  border-radius: 50%;
  width: 16px;
  height: 16px;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

.glow-green {
  box-shadow: 0 0 10px #00ff00; /* Grüner Schein */
}
</style>
