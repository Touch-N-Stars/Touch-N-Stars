<template>
  <!-- Rows are rendered as siblings (on/off ports first, then value ports) so the
       parent decides the layout: stacked on the switch page, a grid in the status
       bar panel. -->
  <div
    v-for="{ port, index, onOff } in rows"
    :key="index"
    class="flex w-full min-h-touch items-center justify-between gap-3 rounded-chip bg-surface-2 px-3 py-2"
  >
    <SwitchName :port="port" />
    <!-- Show the polled hardware state (Value), not TargetValue: NINA only writes
         TargetValue on connect and when the switch is set through NINA itself, so it
         goes stale when another client (NINA UI, Alpaca proxy web UI) flips the port.
         Mirrors NINA's PowerValueConverter (Value > 0). -->
    <toggleButton
      v-if="onOff"
      :label="port.Name"
      :status-value="toggles.shown(index, port.Value > 0)"
      :pending="toggles.isPending(index)"
      @update:status-value="toggleSwitch(index)"
    />
    <DeviceValueInput
      v-else
      class="w-auto! shrink-0"
      labelKey="components.switch.value"
      idPrefix="switch-value"
      :store-value="port.Value"
      :min="port.Minimum"
      :max="port.Maximum"
      :step="portStep(port)"
      :decimalPlaces="portDecimals(port)"
      @set="setValue(index, $event)"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { apiStore } from '@/store/store';
import apiService from '@/services/apiService';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { isOnOffPort, portDecimals, portStep } from '@/utils/switchPorts';
import { useDeviceToggles } from '@/composables/useDeviceToggles';
import DeviceValueInput from '@/components/helpers/DeviceValueInput.vue';
import toggleButton from '@/components/helpers/toggleButton.vue';
import SwitchName from '@/components/switch/SwitchName.vue';

const store = apiStore();
const toggles = useDeviceToggles('switch', 'components.backendErrors.switchSet');

// The index in the list of the device is what the backend takes, so it goes along
const rows = computed(() =>
  (store.switchInfo.WritableSwitches ?? [])
    .map((port, index) => ({ port, index, onOff: isOnOffPort(port) }))
    .sort((a, b) => Number(b.onOff) - Number(a.onOff))
);

function toggleSwitch(index) {
  return toggles.toggle(
    index,
    () => store.switchInfo.WritableSwitches?.[index]?.Value > 0,
    (on) => apiService.setSwitch(index, on ? 1 : 0)
  );
}

async function setValue(index, value) {
  const { Minimum, Maximum } = store.switchInfo.WritableSwitches[index];
  const response = await apiService.setSwitch(index, Math.min(Maximum, Math.max(Minimum, value)));
  reportBackendRefusal(response, 'components.backendErrors.switchSet');
}
</script>
