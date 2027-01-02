<template>
  <!-- The device list of a slot. Not v-model: the INDI setup entry must open its dialog without
       ever becoming the selection, so the change handler decides what to keep. -->
  <select ref="selectEl" class="tns-select" :value="value" @change="onChange">
    <!-- Placeholder for a selection that is not (yet) in the fetched list, e.g. while the list is
         still empty after a backend restart. Hidden once the list contains it, otherwise the
         device would show up twice. -->
    <option v-if="!listed" disabled>{{ value }}</option>
    <!-- PINS: native devices and INDI devices in groups of their own, so it is visible which is
         which, and the INDI setup as the last entry. -->
    <template v-if="groups">
      <optgroup v-if="groups.devices.length" :label="$t('components.indiSetup.groupDevices')">
        <option
          v-for="device in groups.devices"
          :key="device.DisplayName"
          :value="String(device.DisplayName)"
        >
          {{ device.displayLabel }}
        </option>
      </optgroup>
      <optgroup v-if="groups.indi.length" label="INDI">
        <option
          v-for="device in groups.indi"
          :key="device.DisplayName"
          :value="String(device.DisplayName)"
        >
          {{ device.displayLabel }}
        </option>
      </optgroup>
      <optgroup v-if="setupEntry" :label="$t('components.indiSetup.groupSetup')">
        <option :value="INDI_SETUP_OPTION">{{ $t('components.indiSetup.option') }}</option>
      </optgroup>
    </template>
    <template v-else>
      <option
        v-for="device in devices"
        :key="device.DisplayName"
        :value="String(device.DisplayName)"
      >
        {{ device.displayLabel }}
      </option>
    </template>
  </select>
</template>

<script setup>
import { ref, watch } from 'vue';
import { INDI_SETUP_OPTION } from '@/utils/indiSetup';

const props = defineProps({
  /** DisplayName of the selection */
  value: { type: String, default: '' },
  /** Whether the list holds the selection */
  listed: { type: Boolean, default: true },
  devices: { type: Array, required: true },
  /** groupDeviceOptions() of the devices, null for a plain list */
  groups: { type: Object, default: null },
  /** Offers the INDI setup as the last entry, where it has no button of its own */
  setupEntry: { type: Boolean, default: false },
});
const emit = defineEmits(['pick', 'setup']);

const selectEl = ref(null);

function onChange(event) {
  const { value } = event.target;
  if (value === INDI_SETUP_OPTION) {
    // Put the select back on the device it showed: the entry is an action, not a device.
    event.target.value = props.value;
    emit('setup');
    return;
  }
  emit('pick', value);
}

// Without v-model the browser alone decides what the select shows when its options are
// replaced (the placeholder going away, a refetched list) - usually the first entry. Put it
// back on the selection after every such render.
watch(
  () => [props.value, props.devices, props.groups],
  () => {
    if (selectEl.value && selectEl.value.value !== props.value) {
      selectEl.value.value = props.value;
    }
  },
  { flush: 'post' }
);
</script>
