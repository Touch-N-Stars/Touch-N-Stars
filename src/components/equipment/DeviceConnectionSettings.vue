<template>
  <!-- How the picked device is reached (PINS): port, network address, API key. They are read at
       every connect, so they are locked while the device is connected. -->
  <section
    v-if="panels.length"
    class="flex flex-col gap-2"
    data-testid="device-connection-settings"
  >
    <h3 class="tns-section-title">{{ $t('components.equipmentPage.settings') }}</h3>
    <p v-if="isConnected" class="text-xs text-content-muted">
      {{ $t('components.equipmentPage.locked') }}
    </p>
    <fieldset :disabled="isConnected" class="flex min-w-0 flex-col gap-2">
      <template v-for="panel in panels" :key="`${panel}-${device.Id}`">
        <settingsGuiderConnect
          v-if="panel === 'guider'"
          :selectedGuiderDevice="device.DisplayName"
        />
        <SettingsOnStepXConnection v-else-if="panel === 'onstepx'" />
        <SettingsWeather v-else-if="panel === 'weatherKey'" v-bind="picked" />
        <SettingsFilterWheelSlotNum v-else-if="panel === 'slots'" v-bind="picked" />
        <SettingsSwitchSV241Pro v-else-if="panel === 'powerbox'" v-bind="picked" />
        <SettingsAlpacaDirect
          v-else-if="panel === 'alpaca'"
          :ref="(panelRef) => (alpaca = panelRef)"
          :deviceType="types.alpaca"
          :selectedDevice="device.DisplayName"
          :deviceId="device.Id"
          hideConnect
        />
        <SettingsSerialConnection
          v-else
          :equipmentType="types.serial"
          :selectedDevice="device.DisplayName"
        />
      </template>
    </fieldset>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import settingsGuiderConnect from '@/components/guider/settingsGuiderConnect.vue';
import SettingsAlpacaDirect from '@/components/equipment/SettingsAlpacaDirect.vue';
import SettingsFilterWheelSlotNum from '@/components/equipment/SettingsFilterWheelSlotNum.vue';
import SettingsOnStepXConnection from '@/components/equipment/SettingsOnStepXConnection.vue';
import SettingsSerialConnection from '@/components/equipment/SettingsSerialConnection.vue';
import SettingsSwitchSV241Pro from '@/components/equipment/SettingsSwitchSV241Pro.vue';
import SettingsWeather from '@/components/equipment/SettingsWeather.vue';
import { PANEL_TYPES, connectionPanels } from '@/utils/deviceConnectionPanels';

const props = defineProps({
  apiAction: { type: String, required: true },
  /** Entry of the device list */
  device: { type: Object, default: null },
  isConnected: { type: Boolean, default: false },
});

const panels = computed(() => connectionPanels(props.apiAction, props.device));
const types = computed(() => PANEL_TYPES[props.apiAction] ?? {});
const picked = computed(() => ({
  selectedDevice: props.device.DisplayName,
  selectedDeviceObj: props.device,
}));

let alpaca = null;

/** The Alpaca fields are saved with a button; a connect must not go to the old address. */
const saveBeforeConnect = async () => (await alpaca?.saveIfChanged()) ?? true;
defineExpose({ saveBeforeConnect });
</script>
