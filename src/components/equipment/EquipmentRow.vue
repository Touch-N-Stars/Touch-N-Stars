<template>
  <!-- One line of the equipment list: opens the device, and connects it right here. Disconnecting
       takes the device itself, so that no stray tap does it. -->
  <li class="flex items-center gap-2 pr-2" :class="active ? 'bg-accent/10' : ''">
    <button
      type="button"
      class="flex min-h-13 min-w-0 flex-1 items-center gap-3 py-2 pl-3 text-left"
      :aria-current="active ? 'true' : undefined"
      :data-testid="`equipment-${slot.apiName}`"
      @click="$emit('open')"
    >
      <span class="tns-dot h-2.5! w-2.5!" :class="dot"></span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="text-sm font-semibold text-content">{{
          $t(slotNameKey(slot.apiAction))
        }}</span>
        <span v-if="summary" class="text-xs text-content-muted break-words">{{ summary }}</span>
      </span>
      <ChevronRightIcon v-if="!canConnect" class="h-5 w-5 shrink-0 text-content-faint" />
    </button>
    <button
      v-if="canConnect"
      type="button"
      class="tns-btn-secondary w-auto! shrink-0 px-3!"
      :disabled="connecting || isConnecting"
      :aria-label="`${$t('components.selectDevices.connect')}: ${$t(slotNameKey(slot.apiAction))}`"
      :data-testid="`equipment-connect-${slot.apiName}`"
      @click="connect"
    >
      <Spinner v-if="connecting" size="sm" />
      <template v-else>{{ $t('components.selectDevices.connect') }}</template>
    </button>
  </li>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import { useConnectSettling } from '@/composables/useConnectSettling';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { apiStore } from '@/store/store';
import { slotNameKey } from '@/utils/deviceSlots';

const props = defineProps({
  /** Entry of DEVICE_SLOTS */
  slot: { type: Object, required: true },
  /** Whether the profile holds a device for it; null while the profile is not known */
  inProfile: { type: Boolean, default: null },
  name: { type: String, default: '' },
  active: { type: Boolean, default: false },
});
defineEmits(['open']);

const { t } = useI18n();
const store = apiStore();
const problemStore = useDeviceProblemStore();
const { isConnecting, connectBlockers, retryDevice } = useEquipmentConnection();

const connected = computed(() => Boolean(store[props.slot.infoKey].Connected));
const problem = computed(() => problemStore.problemOf(props.slot.apiAction));
const { settling, settle } = useConnectSettling(() => connected.value);
const connecting = computed(
  () => !connected.value && (settling.value || problemStore.isAttemptRunning(props.slot.apiAction))
);
const blockers = computed(() => connectBlockers(props.slot.apiName));

// Before the first event history the states are not known, which is no "not connected"
const canConnect = computed(
  () =>
    props.inProfile &&
    !connected.value &&
    store.eventHistoryBaselineKnown &&
    blockers.value.length === 0
);

const dot = computed(() => {
  if (connected.value) return 'bg-status-ok';
  if (props.inProfile && problem.value) return 'bg-status-warn';
  return 'bg-content-faint';
});

const state = computed(() => {
  if (connected.value) return '';
  if (connecting.value) return t('common.connecting');
  if (!props.inProfile) return '';
  if (problem.value) return t(`components.deviceProblem.titles.${problem.value.kind}`);
  if (!store.eventHistoryBaselineKnown) return t('components.deviceProfile.checking');
  if (blockers.value.length) return blockers.value.map((key) => t(key)).join(' ');
  // Beside its name the button to connect says as much
  return canConnect.value && props.name ? '' : t('components.simpleMode.rig.notConnected');
});
const summary = computed(
  () =>
    [props.name, state.value].filter(Boolean).join(' · ') ||
    (connected.value ? t('components.simpleMode.rig.connected') : '')
);

async function connect() {
  if (await retryDevice(props.slot.apiName)) settle();
}
</script>
