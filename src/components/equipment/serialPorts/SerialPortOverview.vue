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

    <template v-else-if="!focus">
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
        <SerialPortRow
          v-for="row in analysis.ports"
          :key="row.port"
          v-bind="rowState(row)"
          v-on="rowEvents(row)"
        />
      </ul>

      <SerialPortUnresolved :missing="analysis.missing" :searching="analysis.searching" />
    </template>

    <!-- Opened for one device: what concerns it comes first. The others are listed apart, so a
         problem of theirs is not taken for the reason why this one does not connect. -->
    <template v-else>
      <section class="flex flex-col gap-2" data-testid="serial-port-focus">
        <h3 class="text-sm font-semibold text-content">{{ focusName }}</h3>
        <p
          class="rounded-control px-3 py-2 text-sm break-words"
          :class="FOCUS_TONES[focus.status]"
          :data-status="focus.status"
          role="status"
        >
          {{
            $t(`components.serialPorts.focus.${focus.status}`, {
              device: focusName,
              port: focus.path,
            })
          }}
        </p>
        <ul v-if="focus.ports.length" class="flex flex-col gap-2">
          <SerialPortRow
            v-for="row in focus.ports"
            :key="row.port"
            v-bind="rowState(row)"
            v-on="rowEvents(row)"
          />
        </ul>
      </section>

      <p v-if="!analysis.ports.length" class="text-sm text-content-muted">
        {{ $t('components.serialPorts.noPorts') }}
      </p>

      <section
        v-if="focus.freePorts.length"
        class="flex flex-col gap-2"
        data-testid="serial-port-free"
      >
        <h3 class="text-sm font-semibold text-content">
          {{ $t('components.serialPorts.focus.freeTitle') }}
        </h3>
        <ul class="flex flex-col gap-2">
          <SerialPortRow
            v-for="row in focus.freePorts"
            :key="row.port"
            v-bind="rowState(row)"
            v-on="rowEvents(row)"
          />
        </ul>
      </section>

      <section v-if="hasOthers" class="flex flex-col gap-2" data-testid="serial-port-others">
        <h3 class="text-sm font-semibold text-content">
          {{ $t('components.serialPorts.focus.othersTitle') }}
        </h3>
        <p class="text-xs text-content-muted">
          {{ $t('components.serialPorts.focus.othersHint') }}
        </p>
        <ul v-if="focus.others.ports.length" class="flex flex-col gap-2">
          <SerialPortRow
            v-for="row in focus.others.ports"
            :key="row.port"
            v-bind="rowState(row)"
            v-on="rowEvents(row)"
          />
        </ul>
        <SerialPortUnresolved :missing="focus.others.missing" :searching="focus.others.searching" />
      </section>
    </template>

    <template v-if="status === 'ready'">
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
import SerialPortRow from '@/components/equipment/serialPorts/SerialPortRow.vue';
import SerialPortUnresolved from '@/components/equipment/serialPorts/SerialPortUnresolved.vue';
import { useSerialPortOverview } from '@/composables/useSerialPortOverview';
import { slotNameKey } from '@/utils/deviceSlots';
import { focusSerialAnalysis } from '@/utils/serialPorts';

const props = defineProps({
  // Polls only while true, e.g. while the card is open or the dialog shown.
  active: { type: Boolean, default: true },
  // Key of DEVICE_MAP: shows the connections from the point of view of this device
  focusAction: { type: String, default: '' },
});

const { t } = useI18n();
const { status, refreshing, analysis, assignable, refresh, assign } = useSerialPortOverview(
  toRef(props, 'active')
);

const allAssigned = computed(
  () => analysis.value.ports.length > 0 && analysis.value.ports.every((row) => row.devices.length)
);

const FOCUS_TONES = {
  missing: 'bg-status-warn/10 text-status-warn',
  shared: 'bg-status-warn/10 text-status-warn',
  unstable: 'bg-status-warn/10 text-status-warn',
  ok: 'bg-status-ok/10 text-status-ok',
  searching: 'bg-surface-2 text-content-muted',
  none: 'bg-surface-2 text-content-muted',
};
const focus = computed(() =>
  props.focusAction ? focusSerialAnalysis(analysis.value, props.focusAction) : null
);
const focusName = computed(() => (props.focusAction ? t(slotNameKey(props.focusAction)) : ''));
const hasOthers = computed(() => {
  const { ports, missing, searching } = focus.value.others;
  return ports.length + missing.length + searching.length > 0;
});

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

// Props of one SerialPortRow
function rowState(row) {
  return {
    row,
    candidates: candidates(row),
    choice: choices[row.port] ?? '',
    reassigning: Boolean(reassigning[row.port]),
    assigning: assigning.value === row.port,
    saved: Boolean(saved[row.port]),
    failed: Boolean(assignErrors[row.port]),
  };
}

function rowEvents(row) {
  return {
    'update:choice': (apiAction) => (choices[row.port] = apiAction),
    reassign: () => (reassigning[row.port] = true),
    assign: (apiAction) => assignPort(row.port, apiAction),
  };
}

// For the device picked in the port's select, or for one already on the port that should get the
// port's fixed name instead of its numbered one.
async function assignPort(port, apiAction) {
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
