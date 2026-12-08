<template>
  <div class="tns-card flex flex-col gap-3">
    <h3 class="font-bold text-base text-content">
      {{ t('components.mount.meridianLimits.title') }}
    </h3>
    <p class="text-sm text-content-muted">
      {{ t('components.mount.meridianLimits.pierSide') }}
    </p>

    <!-- The connected OnStepX mount's own values, checked against the flip settings -->
    <template v-if="onStepX">
      <p class="text-sm text-content">
        {{
          t('components.mount.meridianLimits.onstepxCurrent', {
            east: onStepX.MeridianLimitEast,
            west: onStepX.MeridianLimitWest,
            side: pierSideLabel(onStepX.PreferredPierSide),
          })
        }}
      </p>
      <MeridianLimitWarnings
        :east="onStepX.MeridianLimitEast"
        :west="onStepX.MeridianLimitWest"
        :pierSide="onStepX.PreferredPierSide"
      />
      <button class="tns-btn-secondary" @click="openOnStepX">
        {{ t('components.mount.meridianLimits.openOnStepX') }}
      </button>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import MeridianLimitWarnings from '@/components/mount/settings/MeridianLimitWarnings.vue';

const { t } = useI18n();
const store = apiStore();
const router = useRouter();

// Only pins' native OnStepX driver lets the app read the mount's limits
const isNativeOnStepX = computed(
  () => store.mountInfo?.Connected && store.mountInfo?.DeviceId === 'OnStepX'
);
const onStepX = ref(null);

async function loadOnStepX() {
  try {
    const data = await apiService.getOnStepXSettings();
    onStepX.value = data?.Success ? data.Response : null;
  } catch (error) {
    // Not fatal: the general explanation stays without the mount's own values
    console.warn('OnStepX settings not available:', error?.message);
    onStepX.value = null;
  }
}

watch(
  isNativeOnStepX,
  (native) => {
    if (native) loadOnStepX();
    else onStepX.value = null;
  },
  { immediate: true }
);

function pierSideLabel(side) {
  return ['East', 'West', 'Best'].includes(side)
    ? t(`components.mount.onstepx.pierSide.${side.toLowerCase()}`)
    : side || '–';
}

function openOnStepX() {
  store.mount.currentTab = 'showOnStepX';
  router.push('/mount');
}
</script>
