<template>
  <p v-if="!hasPorts && !hasGauges" class="tns-card text-sm text-content-muted">
    {{ $t('components.switch.empty') }}
  </p>
  <section v-if="hasPorts" class="tns-card flex flex-col gap-2">
    <h2 class="tns-section-title">{{ $t('components.switch.switch') }}</h2>
    <ControlSwitch />
  </section>
  <section v-if="hasGauges" class="tns-card flex flex-col gap-2">
    <h2 class="tns-section-title">{{ $t('components.switch.gauges') }}</h2>
    <div class="grid gap-2 @md:grid-cols-2"><InfoSwitch /></div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import ControlSwitch from '@/components/switch/ControlSwitch.vue';
import InfoSwitch from '@/components/switch/InfoSwitch.vue';
import { apiStore } from '@/store/store';

const store = apiStore();
const hasPorts = computed(() => store.switchInfo.WritableSwitches?.length > 0);
const hasGauges = computed(() => store.switchInfo.ReadonlySwitches?.length > 0);
</script>
