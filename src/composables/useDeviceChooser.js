// Choosing and connecting the device of one equipment slot: the device list with its retries, the
// selection in the profile, connect, cancel and disconnect. Behind the row of the setup assistant
// (selectDevices.vue) and the device of the equipment page (DeviceSetup.vue).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import apiService from '@/services/apiService';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { useEquipmentStore } from '@/store/equipmentStore';
import { apiStore } from '@/store/store';
import { isAppBackgrounded } from '@/utils/appLifecycle';
import { cancelDeviceConnect, connectDevice } from '@/utils/deviceConnection';
import { hasDriverFinder } from '@/utils/deviceHelp';
import { slotForAction } from '@/utils/deviceSlots';
import {
  DEVICE_MAP,
  getIndiDriver,
  isOfflineDevice,
  setProfileDevice,
} from '@/utils/equipmentDevices';
import { groupDeviceOptions } from '@/utils/indiSetup';

/**
 * @param {object} props apiAction, defaultDeviceId, deviceName, isConnected and optionally
 *   disableConnect, disableConnectMessage, alwaysEnableConfig, configDeviceIds, driverHelp, as
 *   declared in selectDevices.vue
 * @param {(event: 'openConfig'|'deviceSelected', payload: any) => void} emit
 */
export function useDeviceChooser(props, emit) {
  const equipmentStore = useEquipmentStore();
  const problemStore = useDeviceProblemStore();
  const { isConnecting, isReallyConnected } = useEquipmentConnection();
  const store = apiStore();
  const { t } = useI18n();

  const connectLabel = computed(() => {
    if (isToggleCon.value && store.isPINS) return t('common.cancel');
    if (props.disableConnect && props.disableConnectMessage) {
      return t('components.selectDevices.whyNotConnect');
    }
    return props.isConnected
      ? t('components.selectDevices.disconnect')
      : t('components.selectDevices.connect');
  });

  const devices = ref([]);
  const selectedDevice = ref('');
  const error = ref(false);
  const isScanning = ref(false);
  const isToggleCon = ref(false);
  // 'indi' while an OFFLINE device's INDI driver restarts, 'rescan' while it is searched again
  const recovering = ref(null);
  const showPortOverview = ref(false);
  const showDriverFinder = ref(false);
  // Kept in the store: the same for a connect from here and from "connect all", and still there
  // after the page was left.
  const problem = computed(() => problemStore.problemOf(props.apiAction));
  // Its dialog stays open when the problem goes away with the new driver, so it hangs on the device
  // type and not on the problem.
  const offerDriver = computed(
    () =>
      props.driverHelp &&
      store.isPINS &&
      hasDriverFinder(props.apiAction, DEVICE_MAP[props.apiAction]?.indiType)
  );

  // After a backend restart App.vue remounts this page in the very tick isBackendReachable
  // flips to true, while PINS is still enumerating drivers. When the fast retry budget in
  // getDevices() is not enough, keep refetching in the background until a non-empty list
  // arrives instead of leaving the select empty until the user navigates away and back.
  const EMPTY_RETRY_DELAY_MS = 10000;
  let emptyRetryTimer = null;
  // Several triggers can overlap (mount, reloadTrigger, reachability watcher, background
  // timer, rescan button); an older chain must not overwrite a newer list.
  let fetchGeneration = 0;

  function cancelEmptyRetry() {
    if (emptyRetryTimer) {
      clearTimeout(emptyRetryTimer);
      emptyRetryTimer = null;
    }
  }

  function scheduleEmptyRetry() {
    cancelEmptyRetry();
    emptyRetryTimer = setTimeout(() => {
      emptyRetryTimer = null;
      // Do not fire into a dead backend; the reachability watcher refetches as soon as it
      // comes back. A backgrounded app just waits for the next round.
      if (!store.isBackendReachable || isAppBackgrounded.value) {
        scheduleEmptyRetry();
        return;
      }
      getDevices();
    }, EMPTY_RETRY_DELAY_MS);
  }

  const selectedDeviceObj = computed(() =>
    devices.value.find((d) => d.DisplayName === selectedDevice.value)
  );

  // An OFFLINE INDI entry reports no setup dialog, yet its port lives in the profile and is often
  // the very reason it cannot connect: without the cog the port could not be changed anywhere.
  const offlineIndiDevice = computed(() => {
    return isOfflineDevice(selectedDeviceObj.value) && Boolean(getIndiDriver(props.apiAction));
  });

  const configurable = computed(() =>
    Boolean(
      props.alwaysEnableConfig ||
      selectedDeviceObj.value?.HasSetupDialog ||
      offlineIndiDevice.value ||
      props.configDeviceIds?.includes(selectedDeviceObj.value?.Id)
    )
  );
  const configDisabled = computed(
    () => isScanning.value || props.isConnected || !configurable.value
  );

  const displayDevices = computed(() => {
    if (props.apiAction !== 'focusAction') {
      return devices.value.map((d) => ({ ...d, displayLabel: d.DisplayName }));
    }
    return devices.value.map((d) => ({
      ...d,
      displayLabel:
        d.DisplayName === 'MyFocuserPro2 (INDI)' ? 'Gemini / MyFocuserPro2' : d.DisplayName,
    }));
  });

  // INDI drivers only exist on PINS, and the guider is never INDI-driven.
  const offerIndiSetup = computed(() => store.isPINS && Boolean(DEVICE_MAP[props.apiAction]?.indi));
  const groupedDevices = computed(() => groupDeviceOptions(displayDevices.value));
  const showIndiSetup = ref(false);

  // Compared against the rendered option values, not the raw device objects.
  const isSelectedDeviceInList = computed(() =>
    displayDevices.value.some((d) => String(d.DisplayName) === selectedDevice.value)
  );

  // API call with a dynamic `apiAction`, retrying while the backend is still starting up.
  async function getDevices(maxRetries = 3, delayMs = 2000) {
    if (!props.apiAction) {
      console.error('apiAction is not defined');
      return;
    }

    const apiName = props.apiAction.replace('Action', '');
    const generation = ++fetchGeneration;
    const isStale = () => generation !== fetchGeneration;

    cancelEmptyRetry();

    // On a cold start this component mounts before the port handshake in the store has
    // finished. Firing now would only produce ':null/v2/api/...' URLs and burn the first of
    // the three fast retries; the watcher below refetches as soon as that is done.
    if (!store.isApiConnected) {
      scheduleEmptyRetry();
      return;
    }

    error.value = false;
    isScanning.value = true;

    try {
      for (let retryCount = 0; ; retryCount++) {
        let reason = null;
        let isEmptyResult = false;

        try {
          if (!apiService[props.apiAction]) {
            throw new Error(`Invalid API method: ${props.apiAction}`);
          }
          const response = await apiService[props.apiAction]('list-devices');
          if (isStale()) return;

          if (response.Error) {
            reason = `API Error: ${response.Error}`;
          } else if (!Array.isArray(response.Response)) {
            reason = `Faulty API response: ${JSON.stringify(response)}`;
          } else if (response.Response.length === 0) {
            // An empty array can mean the backend has not finished scanning yet.
            devices.value = response.Response;
            reason = 'Empty device list';
            isEmptyResult = true;
          } else {
            devices.value = response.Response;
            return;
          }
        } catch (err) {
          if (isStale()) return;
          reason = `Error: ${err.message}`;
        }

        // Retry: the backend may not be fully initialized yet.
        if (retryCount < maxRetries) {
          console.warn(
            `[${apiName}] ${reason}, retrying in ${delayMs}ms... (${retryCount + 1}/${maxRetries})`
          );
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          if (isStale()) return;
          continue;
        }

        // Fast budget exhausted: keep retrying in the background instead of leaving the
        // list permanently empty.
        console.warn(`[${apiName}] ${reason}, retrying in ${EMPTY_RETRY_DELAY_MS}ms...`);
        error.value = !isEmptyResult;
        scheduleEmptyRetry();
        return;
      }
    } finally {
      if (!isStale()) {
        isScanning.value = false;
      }
    }
  }

  async function configDevice() {
    emit('openConfig', {
      deviceName: props.deviceName,
      apiAction: props.apiAction,
      selectedDeviceDisplayName: selectedDevice.value,
      selectedDeviceObj: selectedDeviceObj.value,
    });
  }

  async function rescanDevices() {
    if (!props.apiAction) {
      console.error('apiAction is not defined');
      return;
    }

    const generation = ++fetchGeneration;
    const isStale = () => generation !== fetchGeneration;

    cancelEmptyRetry();
    error.value = false;
    console.log('scan');
    isScanning.value = true;
    try {
      if (!apiService[props.apiAction]) {
        throw new Error(`Invalid API method: ${props.apiAction}`);
      }
      const response = await apiService[props.apiAction]('rescan');
      console.log(response);
      if (isStale()) return;

      if (response.Error) {
        error.value = true;
        console.error('API Error:', response.Error);
        // A rescan right after a restart can hit a backend that is still starting up.
        scheduleEmptyRetry();
        return;
      }

      if (Array.isArray(response.Response)) {
        devices.value = response.Response;
        if (response.Response.length === 0) {
          scheduleEmptyRetry();
        }
      } else {
        error.value = true;
        console.error('Faulty API response:', response);
        scheduleEmptyRetry();
      }
    } catch (err) {
      if (isStale()) return;
      error.value = true;
      console.error('Error:', err);
      scheduleEmptyRetry();
    } finally {
      if (!isStale()) {
        isScanning.value = false;
      }
    }
  }

  /** @returns {Promise<boolean>} whether a connect worked */
  async function toggleConnection() {
    error.value = false;
    isToggleCon.value = true;

    const deviceId = getDeviceId(selectedDevice.value);
    let connected = false;

    try {
      if (props.isConnected) {
        console.log('disconnect');
        const response = await apiService[props.apiAction]('disconnect');
        if (deviceId == 'PHD2_Single') {
          try {
            await apiService.setPHD2StopGuiding();
          } catch (_) {
            /* not guiding */
          }
          await apiService.disconnectPHD2Equipment();
          await apiService.disconnectPHD2();
        }
        console.log('response', response);
      } else if (
        problem.value &&
        (await isReallyConnected(slotForAction(props.apiAction).apiName))
      ) {
        // It came up after all, e.g. after an answer that got lost. Connecting it again would cut
        // that connection first.
        problemStore.clear(props.apiAction);
        connected = true;
      } else {
        const result = await connectDevice(props.apiAction, selectedDeviceObj.value, {
          t,
          refreshDevices: async () => {
            await getDevices();
            return devices.value;
          },
          onRecovering: (kind) => (recovering.value = kind),
        });
        connected = result.status === 'connected';
        // The filter wheel redirect and the OFFLINE reload can swap the device for another entry.
        if (devices.value.some((d) => d.DisplayName === result.device?.DisplayName)) {
          selectedDevice.value = result.device.DisplayName;
        }
      }
    } catch (err) {
      // A failed connect is in the problem store and shown with its help below the row.
      error.value = props.isConnected;
      console.error('Error connect device: ', err);
    } finally {
      isToggleCon.value = false;
    }
    return connected;
  }

  async function cancelConnect() {
    try {
      await cancelDeviceConnect(props.apiAction);
    } catch (err) {
      console.error('Error cancelling connect: ', err);
    }
  }

  function getDeviceName(deviceId) {
    const device = devices.value.find((d) => String(d.Id) === String(deviceId));
    return device ? device.DisplayName : '';
  }

  function getDeviceId(deviceName) {
    const device = devices.value.find((d) => d.DisplayName === deviceName);
    return device ? String(device.Id) : '';
  }

  function selectDevice(name) {
    selectedDevice.value = name;
    onDeviceSelected();
  }

  // A failed connect in the INDI dialog offers the device settings behind the cog; the host page
  // opens them for the device the dialog found, which the select may not show yet.
  function onIndiSetupOpenConfig(device) {
    showIndiSetup.value = false;
    emit('openConfig', {
      deviceName: props.deviceName,
      apiAction: props.apiAction,
      selectedDeviceDisplayName: device?.DisplayName ?? selectedDevice.value,
      selectedDeviceObj: device ?? selectedDeviceObj.value,
    });
  }

  // Bound to the select's change event rather than a watcher on selectedDevice: that watcher
  // also fires for the programmatic resets from the profile and would write them straight
  // back. Without persisting here the pick would only live in this component and the next
  // device list refresh would overwrite it — which is what made 'No device' unselectable.
  async function onDeviceSelected() {
    const deviceId = getDeviceId(selectedDevice.value);
    if (!deviceId) return;

    error.value = false;
    try {
      await setProfileDevice(props.apiAction, deviceId);
    } catch (err) {
      error.value = true;
      console.error('Error selecting device: ', err);
    }
  }

  watch(
    () => props.isConnected,
    () => {
      console.log('isConnected', props.deviceName);
      isToggleCon.value = false;
    }
  );
  watch([() => props.defaultDeviceId, devices], ([newDeviceId]) => {
    if (!newDeviceId || newDeviceId === '?') return;
    const name = getDeviceName(newDeviceId);
    if (name) {
      selectedDevice.value = name;
    }
  });
  watch(selectedDevice, (newValue) => {
    emit('deviceSelected', newValue);
  });

  watch(
    () => equipmentStore.rescanTrigger[props.apiAction.replace('Action', '')],
    (newValue, oldValue) => {
      if (newValue > 0 && newValue !== oldValue) {
        rescanDevices();
      }
    }
  );
  watch(
    () => equipmentStore.reloadTrigger,
    async (newValue, oldValue) => {
      if (newValue > 0 && newValue !== oldValue) {
        await getDevices();
        // Keep the current selection when the reload came back empty; the devices watcher
        // resolves it once a background retry delivers the list.
        const name = getDeviceName(props.defaultDeviceId);
        if (name) {
          selectedDevice.value = name;
        }
      }
    }
  );

  // A short outage does not always unmount this page (the reconnect overlay is debounced and
  // skipped on /settings), so the list would stay stale without this.
  watch(
    () => store.isBackendReachable,
    (reachable) => {
      if (reachable) {
        getDevices();
      }
    }
  );

  // The port handshake usually completes in well under a second, so waiting for the 10s
  // background retry after a skipped cold-start fetch would be needlessly slow.
  watch(
    () => store.isApiConnected,
    (isConnected) => {
      if (isConnected) {
        getDevices();
      }
    }
  );

  onMounted(async () => {
    await getDevices();
    selectedDevice.value = props.defaultDeviceId;
    selectedDevice.value = getDeviceName(selectedDevice.value);
  });

  onBeforeUnmount(() => {
    // Invalidate any in-flight retry chain so it stops firing requests after unmount.
    fetchGeneration++;
    cancelEmptyRetry();
  });

  return {
    store,
    connectLabel,
    displayDevices,
    groupedDevices,
    selectedDevice,
    selectedDeviceObj,
    isSelectedDeviceInList,
    selectDevice,
    error,
    problem,
    isConnecting,
    isScanning,
    isToggleCon,
    recovering,
    configurable,
    configDisabled,
    configDevice,
    rescanDevices,
    toggleConnection,
    cancelConnect,
    offerDriver,
    offerIndiSetup,
    showDriverFinder,
    showIndiSetup,
    showPortOverview,
    onIndiSetupOpenConfig,
  };
}
