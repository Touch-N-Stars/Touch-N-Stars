<template>
  <div>
    <!-- PINS native guider: rich page (frame, graph, stats, calibration, log, settings).
         Also shown while it is the selected but not yet connected guider, so the guide
         camera can be set up before the first connect. -->
    <NativeGuiderLayout v-if="isNativeGuider" @tab="nativeTab = $event" />

    <!-- PHD2 Mode: New layout with image background -->
    <Phd2GuiderLayout
      v-else-if="store.guiderInfo.DeviceId === 'PHD2_Single'"
      v-model:tab="phd2Tab"
    />

    <!-- Non-PHD2 Mode: Original layout -->
    <template v-else>
      <div class="container max-w-3xl mx-auto p-4">
        <h5 class="text-xl text-center font-bold text-content mb-4">
          {{ $t('components.guider.title') }}
        </h5>
        <!-- PINS' guide camera slot, usable without a guider, e.g. to focus the guide camera -->
        <GuideCameraCard v-if="store.guideCameraInfo.Connected" class="mb-4" />
        <DeviceNotConnected
          v-if="!store.guiderInfo.Connected"
          messageKey="components.guider.notConnected"
          offerEquipment
        />
        <div v-else>
          <!-- Original control buttons layout -->
          <div
            class="flex flex-col md:flex-row gap-1 md:space-x-4 mt-4 border border-line rounded-card bg-surface-1 shadow-lg p-5"
          >
            <ControlGuider />
          </div>

          <!-- Status Component -->
          <div class="mt-4">
            <GuiderStatus />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, h, ref, onBeforeUnmount, watch } from 'vue';
import { apiStore } from '@/store/store';
import { useStatusBarStore } from '@/store/statusBarStore';
import Phd2GuiderLayout from '@/components/guider/PHD2/Phd2GuiderLayout.vue';
import ControlGuider from '@/components/guider/ControlGuider.vue';
import GuiderStatus from '@/components/guider/GuiderStatus.vue';
import GuideCameraCard from '@/components/guider/GuideCameraCard.vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import AsyncLoadState from '@/components/helpers/AsyncLoadState.vue';
import { isNativeGuiderInUse } from '@/utils/nativeGuider';
import { useI18n } from 'vue-i18n';

// Loaded only in native mode, so PHD2 users don't download the native UI and its charts.
const NativeGuiderLayout = defineAsyncComponent({
  loader: () => import('@/components/guider/native/NativeGuiderLayout.vue'),
  // A slow or lost link to the rig must not leave the guider page blank.
  loadingComponent: AsyncLoadState,
  delay: 200,
  timeout: 30000,
  errorComponent: () =>
    h(AsyncLoadState, { failed: true, message: $t('components.guider.native.pageLoadFailed') }),
});

const store = apiStore();
const statusBarStore = useStatusBarStore();
const { t: $t } = useI18n();

const isNativeGuider = computed(() => isNativeGuiderInUse(store));

const phd2Tab = ref('showGuiding');

// Keep the native graph tab and dashboard free of a second graph. Only the
// connected frame tab embeds the same drawer as the PHD2 camera.
const nativeTab = ref(null);
const guidingPageTab = computed(() => {
  if (store.showSkyAtlas) return null;
  if (isNativeGuider.value) {
    return nativeTab.value === 'frame' && store.guiderInfo.Connected ? 'showGuiding' : 'native';
  }
  return store.guiderInfo.DeviceId === 'PHD2_Single' ? phd2Tab.value : null;
});

watch(guidingPageTab, (tab) => statusBarStore.setGuidingPageTab(tab), { immediate: true });

const showsOtherGuider = computed(
  () =>
    store.guiderInfo.Connected &&
    !isNativeGuider.value &&
    store.guiderInfo.DeviceId !== 'PHD2_Single'
);
watch(
  showsOtherGuider,
  (shown) => (shown ? statusBarStore.showGraphForPage() : statusBarStore.leaveGraphPage()),
  { immediate: true }
);

// Before, not after: a page that replaces this one is set up before onUnmounted runs.
onBeforeUnmount(() => {
  statusBarStore.setGuidingPageTab(null);
  statusBarStore.leaveGraphPage();
});
</script>
