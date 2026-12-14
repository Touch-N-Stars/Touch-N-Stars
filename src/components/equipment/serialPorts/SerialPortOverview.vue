<template>
  <div class="flex flex-col gap-3" data-testid="serial-port-overview">
    <div class="flex items-start justify-between gap-2">
      <p class="text-xs text-content-muted">{{ $t('components.serialPorts.intro') }}</p>
      <button
        class="tns-btn-secondary w-auto! px-3! min-h-touch shrink-0"
        :aria-label="$t('components.serialPorts.refresh')"
        :title="$t('components.serialPorts.refresh')"
        :disabled="refreshing"
        @click="refresh"
      >
        <Spinner v-if="refreshing" size="sm" />
        <ArrowPathIcon v-else class="h-5 w-5" />
      </button>
    </div>

    <div v-if="status === 'idle'" class="flex justify-center p-4 text-content-muted">
      <Spinner size="md" />
    </div>

    <p
      v-else-if="status === 'error'"
      class="flex items-start gap-2 text-sm text-status-danger"
      role="alert"
    >
      <ExclamationTriangleIcon class="h-5 w-5 shrink-0" />
      <span>{{ $t('components.serialPorts.loadFailed') }}</span>
    </p>

    <template v-else>
      <p
        v-if="analysis.warningCount"
        class="rounded-control bg-status-warn/10 px-3 py-2 text-sm text-status-warn"
        role="status"
      >
        {{ $t('components.serialPorts.warningSummary', analysis.warningCount) }}
      </p>
      <!-- Only when every cable has its device: an adapter nobody uses is often the very reason
           a device does not connect, so 'no problems' would mislead there. -->
      <p
        v-else-if="allAssigned"
        class="rounded-control bg-status-ok/10 px-3 py-2 text-sm text-status-ok"
        role="status"
      >
        {{ $t('components.serialPorts.allGood') }}
      </p>

      <p v-if="!analysis.ports.length" class="text-sm text-content-muted">
        {{ $t('components.serialPorts.noPorts') }}
      </p>

      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="row in analysis.ports"
          :key="row.port"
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
                {{ adapterName(row) }}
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
                row.devices.length
                  ? 'bg-status-ok/10 text-status-ok'
                  : 'bg-surface-3 text-content-muted'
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
                :disabled="assigning === row.port"
                data-testid="serial-port-fix-name"
                @click="assignPort(row.port, device.apiAction)"
              >
                <Spinner v-if="assigning === row.port" size="sm" />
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

          <p v-if="saved[row.port]" class="text-xs text-status-ok" role="status">
            {{ $t('components.serialPorts.saved') }}
          </p>

          <!-- The profile can be wrong about which cable this is, so an assigned port can be
               given to another device as well - behind a button, not to crowd every row. -->
          <button
            v-if="row.devices.length && candidates(row).length && !reassigning[row.port]"
            class="tns-btn-ghost self-start min-h-touch text-sm"
            data-testid="serial-port-reassign"
            @click="reassigning[row.port] = true"
          >
            {{ $t('components.serialPorts.otherDevice') }}
          </button>

          <div
            v-if="candidates(row).length && (!row.devices.length || reassigning[row.port])"
            class="flex flex-wrap items-center gap-2"
          >
            <label :for="selectId(row.port)" class="tns-label w-full">
              {{ $t('components.serialPorts.assignLabel') }}
            </label>
            <!-- Not v-model: the key does not exist before the first pick, and the select
                 would then show no option at all instead of the placeholder. -->
            <select
              :id="selectId(row.port)"
              :value="choices[row.port] || ''"
              class="tns-select min-w-0 flex-1"
              :disabled="assigning === row.port"
              @change="choices[row.port] = $event.target.value"
            >
              <option value="">{{ $t('components.serialPorts.assignPlaceholder') }}</option>
              <option v-for="apiAction in candidates(row)" :key="apiAction" :value="apiAction">
                {{ $t(serialSlotNameKey(apiAction)) }}
              </option>
            </select>
            <button
              class="tns-btn-primary w-auto! min-h-touch"
              :disabled="!choices[row.port] || assigning === row.port"
              @click="assignPort(row.port)"
            >
              <Spinner v-if="assigning === row.port" size="sm" />
              <span>{{ $t('components.serialPorts.assign') }}</span>
            </button>
            <p class="w-full text-xs text-content-muted">
              {{ $t('components.serialPorts.assignHint') }}
              <template v-if="row.devices.length">
                {{ $t('components.serialPorts.reassignHint') }}
              </template>
            </p>
          </div>

          <p v-if="assignErrors[row.port]" class="text-xs text-status-danger" role="alert">
            {{ $t('components.serialPorts.assignFailed') }}
          </p>
        </li>
      </ul>

      <section v-if="analysis.missing.length" class="flex flex-col gap-2">
        <h3 class="text-sm font-semibold text-status-warn">
          {{ $t('components.serialPorts.missingTitle') }}
        </h3>
        <div
          v-for="device in analysis.missing"
          :key="device.apiAction"
          class="flex flex-col gap-1 rounded-control border border-status-warn p-3"
        >
          <SerialPortDeviceLine :device="device" />
          <p class="text-xs text-status-warn break-all">
            {{ $t('components.serialPorts.missingPort', { port: device.path }) }}
          </p>
        </div>
      </section>

      <section v-if="analysis.searching.length" class="flex flex-col gap-2">
        <h3 class="text-sm font-semibold text-content">
          {{ $t('components.serialPorts.searchingTitle') }}
        </h3>
        <p class="text-xs text-content-muted">{{ $t('components.serialPorts.searchingHint') }}</p>
        <div
          v-for="device in analysis.searching"
          :key="device.apiAction"
          class="rounded-control border border-line p-3"
        >
          <SerialPortDeviceLine :device="device" />
        </div>
      </section>

      <p
        v-if="analysis.ports.some((row) => !row.devices.length)"
        class="text-xs text-content-muted"
      >
        {{ $t('components.serialPorts.unplugTip') }}
      </p>

      <p
        v-if="analysis.ports.some((row) => !row.devices.length) && !assignable.length"
        class="text-xs text-content-muted"
      >
        {{ $t('components.serialPorts.noAssignable') }}
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, reactive, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowPathIcon, ExclamationTriangleIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import SerialPortDeviceLine from '@/components/equipment/serialPorts/SerialPortDeviceLine.vue';
import { serialSlotNameKey, useSerialPortOverview } from '@/composables/useSerialPortOverview';

const props = defineProps({
  // Polls only while true, e.g. while the card is open or the dialog shown.
  active: { type: Boolean, default: true },
});

const { t } = useI18n();
const { status, refreshing, analysis, assignable, refresh, assign } = useSerialPortOverview(
  toRef(props, 'active')
);

const allAssigned = computed(
  () => analysis.value.ports.length > 0 && analysis.value.ports.every((row) => row.devices.length)
);

const choices = reactive({});
const assignErrors = reactive({});
// Ports whose last save went through, for the 'takes effect on the next connect' note.
const saved = reactive({});
// Assigned ports whose picker the user opened to put another device there.
const reassigning = reactive({});
const assigning = ref('');

// Devices that can be put on this port: the ones already there are left out.
function candidates(row) {
  return assignable.value.filter(
    (apiAction) => !row.devices.some((device) => device.apiAction === apiAction)
  );
}

function adapterName(row) {
  if (row.chip) return t(`components.serialPorts.chips.${row.chip}.name`);
  return row.description || t('components.serialPorts.unknownAdapter');
}

// One select per port; the id must stay unique and valid as an element id.
function selectId(port) {
  return `serial-assign-${port.replace(/[^a-zA-Z0-9]/g, '-')}`;
}

// From the free port's select, or for a device already on the port that should get the
// port's fixed name instead of its numbered one.
async function assignPort(port, deviceAction = '') {
  const apiAction = deviceAction || choices[port];
  if (!apiAction) return;
  assigning.value = port;
  assignErrors[port] = false;
  saved[port] = false;
  try {
    assignErrors[port] = !(await assign(apiAction, port));
    saved[port] = !assignErrors[port];
    if (saved[port]) {
      choices[port] = '';
      reassigning[port] = false;
    }
  } catch (error) {
    console.error('[serialPorts] Error assigning the port:', error);
    assignErrors[port] = true;
  } finally {
    assigning.value = '';
  }
}
</script>
