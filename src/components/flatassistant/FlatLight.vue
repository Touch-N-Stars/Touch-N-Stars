<template>
  <section class="tns-card flex flex-col gap-3" data-testid="flat-light">
    <h2 class="tns-section-title">{{ $t('components.flatassistant.light.title') }}</h2>
    <FlatChoice
      v-model="setup.light"
      :options="lights"
      :label="$t('components.flatassistant.light.title')"
    />
    <p class="text-sm text-content-muted">
      {{ $t(`components.flatassistant.light.${setup.light}Hint`) }}
    </p>

    <template v-if="setup.light === 'panel'">
      <div v-if="!setup.panelConnected" class="flex flex-col gap-2">
        <p class="text-sm text-status-warn">{{ $t('components.flatassistant.blocked.panel') }}</p>
        <ConnectDevice device="flatdevice" compact />
      </div>
      <div v-else-if="setup.panelDimmable" class="flex flex-col gap-2">
        <p class="tns-label">{{ $t('components.flatassistant.light.adjust') }}</p>
        <FlatChoice
          v-model="setup.adjust"
          :options="adjustments"
          :label="$t('components.flatassistant.light.adjust')"
        />
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ConnectDevice from '@/components/equipment/ConnectDevice.vue';
import FlatChoice from './FlatChoice.vue';
import { FLAT_LIGHTS } from '@/utils/flatAssistant';

// useFlatSetup()
const { setup } = defineProps({ setup: { type: Object, required: true } });
const { t } = useI18n();

const lights = computed(() =>
  FLAT_LIGHTS.map((value) => ({ value, name: t(`components.flatassistant.light.${value}`) }))
);
const adjustments = computed(() => [
  { value: 'brightness', name: t('components.flatassistant.brightness') },
  { value: 'exposure', name: t('components.flatassistant.exposure_time') },
]);
</script>
