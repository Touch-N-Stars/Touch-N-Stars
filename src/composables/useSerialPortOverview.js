import { ref, computed, toValue } from 'vue';
import { apiStore } from '@/store/store';
import apiService from '@/services/apiService';
import apiPinsService from '@/services/apiPinsService';
import { DEVICE_MAP, assignSerialPort } from '@/utils/equipmentDevices';
import { slotForAction } from '@/utils/deviceSlots';
import { useBackgroundAwarePolling } from '@/utils/appLifecycle';
import {
  analyzeSerialSetup,
  assignableSerialDevices,
  canUseSerialPort,
  describeSerialDevice,
  isNativeOnStepX,
  preferredPortPath,
  serialPortIndex,
} from '@/utils/serialPorts';

// The device types that can sit on a serial port. Cameras and the guider talk USB or PHD2, never
// a port.
export const SERIAL_SLOTS = [
  'mountAction',
  'focusAction',
  'filterAction',
  'rotatorAction',
  'switchAction',
  'flatdeviceAction',
  'weatherAction',
  'domeAction',
  'safetyAction',
].map(slotForAction);

// Ports come and go with a cable; 5 s is quick enough to see a plug-in while looking.
const POLL_MS = 5000;

function profileSection(store, apiAction) {
  return store.profileInfo?.[DEVICE_MAP[apiAction].section];
}

/**
 * Whether this backend has serial INDI settings at all. Only the PINS profile carries
 * IndiPort; official NINA with ASCOM drivers has no port the app could show.
 */
export function useSerialPortSupport() {
  const store = apiStore();
  return computed(() =>
    SERIAL_SLOTS.some((slot) => {
      const settings = profileSection(store, slot.apiAction);
      return Boolean(settings) && 'IndiPort' in settings;
    })
  );
}

/**
 * Whether a failed connect of this device may point to the USB overview: a device type that can
 * sit on a serial port, set to one in the profile. Simulators need no cable, and a driver in
 * network mode or with a USB library of its own never uses the port.
 */
export function useSerialPortCheck(apiAction) {
  const store = apiStore();
  const support = useSerialPortSupport();
  return computed(() => {
    const action = toValue(apiAction);
    if (!support.value || !SERIAL_SLOTS.some((slot) => slot.apiAction === action)) return false;
    return canUseSerialPort(action, profileSection(store, action));
  });
}

/**
 * The serial port overview: detected ports, the devices set to them and their state.
 * Polls only while `activeRef` is true and the app is in the foreground.
 */
export function useSerialPortOverview(activeRef) {
  const store = apiStore();
  const inventory = ref(null);
  const liveByDevice = ref({});
  // 'idle' before the first answer, then 'ready' or 'error'.
  const status = ref('idle');
  const refreshing = ref(false);

  // The INDI snapshot of every selected device, keyed by its INDI name (the profile Id).
  // Missing on plugin versions without /indi/properties: the overview then goes by the
  // profile alone.
  async function loadLiveStates() {
    const ids = new Set();
    for (const slot of SERIAL_SLOTS) {
      const settings = profileSection(store, slot.apiAction);
      if (isNativeOnStepX(slot.apiAction, settings)) continue;
      if (settings?.IndiDriver && settings.IndiDriver !== 'None' && settings.Id) {
        ids.add(String(settings.Id));
      }
    }
    const entries = await Promise.all(
      [...ids].map(async (id) => {
        try {
          const response = await apiPinsService.getINDIProperties(id);
          const list = Array.isArray(response?.Response) ? response.Response : [];
          return [id, list.find((snapshot) => snapshot?.Device === id) ?? null];
        } catch {
          return [id, null];
        }
      })
    );
    return Object.fromEntries(entries);
  }

  async function refresh() {
    if (refreshing.value) return;
    refreshing.value = true;
    try {
      const result = await apiService.serialPortInventory();
      // Aborted on app resume: keep what is shown, the next tick asks again.
      if (result.canceled) return;
      if (!result.ok) {
        inventory.value = null;
        status.value = 'error';
        return;
      }
      liveByDevice.value = await loadLiveStates();
      inventory.value = result.inventory;
      status.value = 'ready';
    } catch (error) {
      console.error('[serialPorts] Error loading the port overview:', error);
      inventory.value = null;
      status.value = 'error';
    } finally {
      refreshing.value = false;
    }
  }

  useBackgroundAwarePolling(refresh, POLL_MS, activeRef, { immediate: true });

  const slots = computed(() =>
    SERIAL_SLOTS.map((slot) => {
      const settings = profileSection(store, slot.apiAction);
      return {
        apiAction: slot.apiAction,
        settings,
        live: settings?.Id ? (liveByDevice.value[String(settings.Id)] ?? null) : null,
        connected: store[slot.infoKey]?.Connected === true,
      };
    })
  );

  const index = computed(() => serialPortIndex(inventory.value));

  const analysis = computed(() =>
    analyzeSerialSetup(index.value, slots.value.map(describeSerialDevice).filter(Boolean))
  );

  const assignable = computed(() =>
    assignableSerialDevices(slots.value).map((slot) => slot.apiAction)
  );

  async function assign(apiAction, port) {
    const entry = index.value.ports.find((candidate) => candidate.port === port);
    const ok = await assignSerialPort(apiAction, preferredPortPath(entry, index.value.ports));
    await refresh();
    return ok;
  }

  return { status, refreshing, analysis, assignable, refresh, assign };
}
