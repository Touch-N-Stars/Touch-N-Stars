<template>
  <!-- One USB connection in the serial port overview: the adapter, the devices set to it and the
       picker that puts a device there. The overview keeps the state: the row can move to another
       section when the assignment changes, and its "saved" note has to survive that. -->
  <li
    class="flex flex-col gap-2 rounded-control border p-3"
    :class="row.shared ? 'border-status-warn' : 'border-line'"
  >
    <div class="flex items-start justify-between gap-2">
      <!-- What the adapter calls itself first: a beginner recognises 'Pegasus Astro' sooner
           than /dev/ttyACM0. The kernel name stays for support and the device settings. -->
      <!-- A bare chip name like 'USB Serial' tells a beginner nothing, so a known generic
           chip is named with the kind of hardware it usually sits in. -->
      <div class="min-w-0">
        <p class="text-sm font-semibold text-content break-words">
          {{ adapterName }}
        </p>
        <p v-if="row.chip" class="text-xs text-content-muted" data-testid="serial-port-chip">
          {{ $t(`components.serialPorts.chips.${row.chip}.hint`) }}
        </p>
        <p class="text-xs text-content-faint break-all">
          <span v-if="row.chip && row.description">{{ row.description }} · </span>
          <span class="font-mono">{{ row.port }}</span>
        </p>
      </div>
      <span
        class="shrink-0 rounded-full px-2 py-0.5 text-xs"
        :class="
          row.devices.length ? 'bg-status-ok/10 text-status-ok' : 'bg-surface-3 text-content-muted'
        "
      >
        {{
          row.devices.length
            ? $t('components.serialPorts.assigned')
            : $t('components.serialPorts.notAssigned')
        }}
      </span>
    </div>

    <div
      v-for="device in row.devices"
      :key="device.apiAction"
      class="flex flex-col gap-1 border-t border-line pt-2"
    >
      <SerialPortDeviceLine :device="device" />
      <template v-if="device.unstableName">
        <p class="text-xs text-status-warn">
          {{ $t('components.serialPorts.unstableName', { port: device.configuredPort }) }}
        </p>
        <!-- The driver reads the port on connect only, so it has to be disconnected. -->
        <button
          v-if="!device.connected"
          class="tns-btn-secondary w-auto! self-start min-h-touch"
          :disabled="assigning"
          data-testid="serial-port-fix-name"
          @click="emit('assign', device.apiAction)"
        >
          <Spinner v-if="assigning" size="sm" />
          <span>{{ $t('components.serialPorts.useFixedName') }}</span>
        </button>
        <p v-else class="text-xs text-content-muted">
          {{ $t('components.serialPorts.disconnectToFix') }}
        </p>
      </template>
    </div>

    <p v-if="row.shared" class="text-xs text-status-warn">
      {{ $t('components.serialPorts.shared') }}
    </p>

    <p v-if="saved" class="text-xs text-status-ok" role="status">
      {{ $t('components.serialPorts.saved') }}
    </p>

    <!-- The profile can be wrong about which cable this is, so an assigned port can be
         given to another device as well - behind a button, not to crowd every row. -->
    <button
      v-if="row.devices.length && candidates.length && !reassigning"
      class="tns-btn-ghost self-start min-h-touch text-sm"
      data-testid="serial-port-reassign"
      @click="emit('reassign')"
    >
      {{ $t('components.serialPorts.otherDevice') }}
    </button>

    <div
      v-if="candidates.length && (!row.devices.length || reassigning)"
      class="flex flex-wrap items-center gap-2"
    >
      <label :for="selectId" class="tns-label w-full">
        {{ $t('components.serialPorts.assignLabel') }}
      </label>
      <select
        :id="selectId"
        :value="choice"
        class="tns-select min-w-0 flex-1"
        :disabled="assigning"
        @change="emit('update:choice', $event.target.value)"
      >
        <option value="">{{ $t('components.serialPorts.assignPlaceholder') }}</option>
        <option v-for="apiAction in candidates" :key="apiAction" :value="apiAction">
          {{ $t(slotNameKey(apiAction)) }}
        </option>
      </select>
      <button
        class="tns-btn-primary w-auto! min-h-touch"
        :disabled="!choice || assigning"
        @click="emit('assign', choice)"
      >
        <Spinner v-if="assigning" size="sm" />
        <span>{{ $t('components.serialPorts.assign') }}</span>
      </button>
      <p class="w-full text-xs text-content-muted">
        {{ $t('components.serialPorts.assignHint') }}
        <template v-if="row.devices.length">
          {{ $t('components.serialPorts.reassignHint') }}
        </template>
      </p>
    </div>

    <p v-if="failed" class="text-xs text-status-danger" role="alert">
      {{ $t('components.serialPorts.assignFailed') }}
    </p>
  </li>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import Spinner from '@/components/helpers/Spinner.vue';
import SerialPortDeviceLine from '@/components/equipment/serialPorts/SerialPortDeviceLine.vue';
import { slotNameKey } from '@/utils/deviceSlots';

const props = defineProps({
  // Entry of analyzeSerialSetup().ports
  row: { type: Object, required: true },
  // apiActions of the devices that can be put on this connection
  candidates: { type: Array, required: true },
  // The candidate picked but not saved yet
  choice: { type: String, default: '' },
  // The picker of a connection that has a device already was opened
  reassigning: { type: Boolean, default: false },
  assigning: { type: Boolean, default: false },
  saved: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
});

// `assign` carries the apiAction of the device to put here
const emit = defineEmits(['update:choice', 'reassign', 'assign']);

const { t } = useI18n();

const adapterName = computed(() => {
  if (props.row.chip) return t(`components.serialPorts.chips.${props.row.chip}.name`);
  return props.row.description || t('components.serialPorts.unknownAdapter');
});

// One select per port; the id must stay unique and valid as an element id.
const selectId = computed(() => `serial-assign-${props.row.port.replace(/[^a-zA-Z0-9]/g, '-')}`);
</script>
