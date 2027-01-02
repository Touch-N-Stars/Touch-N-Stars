// "Connect all" / "Disconnect all" for the devices of the active profile, shared by the
// equipment page and the simple mode home page so both connect in the same order and
// apply the same INDI/PINS workarounds.
import { computed, ref, unref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { useGuiderStore } from '@/store/guiderStore';
import { useEquipmentStore } from '@/store/equipmentStore';
import apiService from '@/services/apiService';
import { checkMountConnectionPermission } from '@/utils/locationSyncUtils';
import {
  apiActionForApiName,
  getIndiDriver,
  isIndiDevice,
  isOfflineDevice,
  phd2ConnectBlockers,
  redirectManualFilterWheel,
  reloadIndiDriver,
  resolveReloadedDevice,
  setProfileDevice,
} from '@/utils/equipmentDevices';
import { connectDevice, connectProfileDevice } from '@/utils/deviceConnection';
import { slotForApiName } from '@/utils/deviceSlots';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { useToastStore } from '@/store/toastStore';
import { equipmentInUse, isNativeGuiderInUse, usesGuideCameraSlot } from '@/utils/nativeGuider';

// Module level, so a connect started on one page still shows as running on the other.
const isConnecting = ref(false);
const isDisconnecting = ref(false);

/**
 * @param {{ selectedGuiderDevice?: import('vue').Ref<string> | string }} [options]
 *   The guider picked in the equipment page's chooser (display name). Without one, the
 *   connected guider or the profile's guider decides whether the guide camera slot counts.
 */
export function useEquipmentConnection({ selectedGuiderDevice = '' } = {}) {
  const { t } = useI18n();
  const store = apiStore();
  const guiderStore = useGuiderStore();
  const equipmentStore = useEquipmentStore();
  const problemStore = useDeviceProblemStore();

  // The PINS native guider neither needs the PHD2 guide camera pick nor PHD2's mount-first rule.
  const isNativeGuiderChoice = computed(() =>
    isNativeGuiderInUse(store, unref(selectedGuiderDevice))
  );
  // One guide camera row per guider: the PINS slot only for the native guider.
  const guideCameraSlot = computed(() => usesGuideCameraSlot(store, unref(selectedGuiderDevice)));
  // What 'connect all' handles: without the slot while PHD2 is the guider.
  const equipmentToConnect = computed(() =>
    equipmentInUse(store.existingEquipmentList, { guideCameraSlot: guideCameraSlot.value })
  );

  function isDeviceConnected(apiName) {
    const slot = slotForApiName(apiName);
    return slot ? store[slot.infoKey].Connected : false;
  }

  const allConnected = computed(() =>
    equipmentToConnect.value.every((device) => isDeviceConnected(device.apiName))
  );

  const hasAnyConnection = computed(() =>
    store.existingEquipmentList.some((device) => isDeviceConnected(device.apiName))
  );

  /** Locale keys of what a device still needs before it can connect: PHD2 on PINS only. */
  function connectBlockers(apiName) {
    const chosen = store.existingEquipmentList.find((device) => device.apiName === apiName);
    return phd2ConnectBlockers({
      selectedGuider: apiName === 'guider' && chosen?.id === 'PHD2_Single' ? 'PHD2' : '',
      isPINS: store.isPINS,
      mountConnected: store.mountInfo.Connected,
      guidecamOk: guiderStore.guidecamOk,
    });
  }

  /**
   * The devices in use that have a problem, in the order of the profile. The outcome comes from
   * the connect's own answer: the polled state follows the event history and may lag by 15 s.
   */
  const problemDevices = computed(() =>
    equipmentToConnect.value.filter((device) =>
      problemStore.problemOf(apiActionForApiName(device.apiName))
    )
  );

  /**
   * Asks the backend itself: connecting a device that is connected already would disconnect it
   * first (NINA does that on every connect), in the middle of an exposure if it has to be.
   */
  async function isReallyConnected(apiName) {
    const apiAction = apiActionForApiName(apiName);
    if (!apiAction) return false;
    const info = await apiService[apiAction]('info');
    if (info?.Success && info.Response) return info.Response.Connected === true;
    return isDeviceConnected(apiName);
  }

  function waitForMountConnected(timeoutMs = 30000) {
    if (store.mountInfo.Connected) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        unwatch();
        resolve(false);
      }, timeoutMs);
      const unwatch = watch(
        () => store.mountInfo.Connected,
        (connected) => {
          if (connected) {
            clearTimeout(timer);
            unwatch();
            resolve(true);
          }
        }
      );
    });
  }

  /**
   * Devices powered by the switch only appear on the USB bus after their port is on — too
   * late for an INDI driver that was started earlier. PINS then lists them as OFFLINE and
   * every connect attempt fails. Restart those drivers before the connect loop runs.
   */
  async function reloadOfflineIndiDrivers() {
    let reloaded = false;

    for (const device of equipmentToConnect.value) {
      const apiAction = apiActionForApiName(device.apiName);
      // Skip everything that is not INDI-backed; native drivers re-enumerate on their own.
      if (!apiAction || !getIndiDriver(apiAction)) continue;
      // Reloading a driver tears down its connection — never touch the switch we just
      // connected, or anything else that is already up.
      if (isDeviceConnected(device.apiName)) continue;

      try {
        const response = await apiService[apiAction]('list-devices');
        const list = Array.isArray(response?.Response) ? response.Response : [];
        const entry = list.find((d) => String(d.Id) === String(device.id));
        // OFFLINE alone is not enough: an Alpaca device whose server is down is OFFLINE too,
        // and restarting an INDI driver of the same type would not bring it back.
        if (!isOfflineDevice(entry) || !isIndiDevice(entry)) continue;
        if (!(await reloadIndiDriver(apiAction))) continue;
        reloaded = true;

        // The restarted driver derives the Id from the INDI device name, which need not match
        // the Id the profile stored. Since connectAll() connects without ?to=, it would keep
        // using the dead profile Id — so write the resolved one back.
        const refreshed = await apiService[apiAction]('list-devices');
        const resolved = resolveReloadedDevice(
          entry,
          Array.isArray(refreshed?.Response) ? refreshed.Response : []
        );
        if (!resolved) {
          console.warn(`[Connect Equipment] ${device.apiName} did not come back after the reload`);
          continue;
        }
        if (String(resolved.Id) !== String(device.id)) {
          await setProfileDevice(apiAction, String(resolved.Id));
        }
      } catch (error) {
        // One device must not stop the others from connecting.
        console.warn(`[Connect Equipment] INDI driver reload failed for ${device.apiName}`, error);
      }
    }

    // Only refresh the selects when a driver actually changed; otherwise this would fire an
    // extra list-devices per device on every connectAll.
    if (reloaded) {
      equipmentStore.triggerReload();
    }
  }

  /**
   * connectAll() connects without ?to=, so a profile still pointing at the INDI manual wheel
   * has to be rewritten to NINA's built-in one first (see equipmentDevices.js for why).
   */
  async function redirectManualFilterWheelBeforeConnect() {
    if (isDeviceConnected('filter')) return;
    try {
      if (await redirectManualFilterWheel()) {
        equipmentStore.triggerReload();
      }
    } catch (error) {
      // The connect loop reports the failure if the wheel really cannot be connected.
      console.warn('[Connect Equipment] manual filter wheel redirect failed', error);
    }
  }

  // Connects one device of the profile. A failure is recorded in the problem store and must not
  // keep the devices after it from connecting.
  async function connectProfileSlot(apiName, options) {
    try {
      const result = await connectProfileDevice(apiActionForApiName(apiName), options);
      return !result.powerBlocked;
    } catch (error) {
      console.warn(`[Connect Equipment] ${apiName} did not connect:`, error.message);
      return true;
    }
  }

  /** @returns {Promise<boolean>} false when the remaining devices must not be connected */
  async function connectOne(device) {
    if (await isReallyConnected(device.apiName)) {
      problemStore.clear(apiActionForApiName(device.apiName));
      return true;
    }
    if (device.apiName === 'mount') {
      if (!(await checkMountConnectionPermission(t))) return false;
      return connectProfileSlot('mount', {
        // The guider needs the mount, so the state has to be known here before going on.
        confirm: async () => (await waitForMountConnected()) || isReallyConnected('mount'),
      });
    }
    if (device.apiName === 'guider' && store.isPINS && !isNativeGuiderChoice.value) {
      if (!store.mountInfo.Connected || !guiderStore.guidecamOk) {
        console.warn(
          '[Connect Equipment] Mount must be connected or guide camera must be match before connecting guider in PINS mode'
        );
        return true;
      }
    }
    return connectProfileSlot(device.apiName);
  }

  async function connectAll() {
    if (isConnecting.value) return;
    isConnecting.value = true;
    // The list belongs to this profile on this backend; once either changes, stop.
    const { connectionEpoch } = store;
    const { generation } = problemStore;
    const isObsolete = () =>
      store.connectionEpoch !== connectionEpoch || problemStore.generation !== generation;
    try {
      const hasSwitch = store.existingEquipmentList.some((d) => d.apiName === 'switch');
      if (hasSwitch && !(await isReallyConnected('switch'))) {
        if (!(await connectProfileSlot('switch'))) return;
        // Time for what the switch powers to boot and show up on the USB bus
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
      if (isObsolete()) return;

      await reloadOfflineIndiDrivers();
      await redirectManualFilterWheelBeforeConnect();

      for (const device of [...equipmentToConnect.value]) {
        if (isObsolete()) return;
        if (device.apiName === 'switch') continue;
        if (!(await connectOne(device))) return;
      }
    } catch (error) {
      console.error(t('components.connectEquipment.connectAllError'), error);
    } finally {
      isConnecting.value = false;
    }
  }

  /**
   * Connects one device of the profile again, for pages without a device dropdown. Goes by the
   * device list, so an OFFLINE device is looked for again as the dropdown's connect does.
   * @returns {Promise<boolean>} whether the device is connected now
   */
  async function retryDevice(apiName) {
    const apiAction = apiActionForApiName(apiName);
    if (!apiAction || isConnecting.value || problemStore.isAttemptRunning(apiAction)) return false;
    if (await isReallyConnected(apiName)) {
      problemStore.clear(apiAction);
      return true;
    }
    const listDevices = async () => {
      const response = await apiService[apiAction]('list-devices');
      return Array.isArray(response?.Response) ? response.Response : [];
    };
    const { id } = store.existingEquipmentList.find((d) => d.apiName === apiName) ?? {};
    const entry = (await listDevices()).find((device) => String(device.Id) === String(id));
    try {
      if (entry) {
        const { status } = await connectDevice(apiAction, entry, {
          t,
          refreshDevices: listDevices,
        });
        return status === 'connected';
      }
      if (apiName === 'mount' && !(await checkMountConnectionPermission(t))) return false;
      return (await connectProfileDevice(apiAction)).status === 'connected';
    } catch (error) {
      console.warn(`[Connect Equipment] ${apiName} did not connect:`, error.message);
      return false;
    }
  }

  async function disconnectAll() {
    const confirmed = await useToastStore().showConfirmation(
      t('components.connectEquipment.disconnectAll'),
      t('components.connectEquipment.disconnectAllConfirmation'),
      t('components.connectEquipment.disconnectAll'),
      t('common.cancel')
    );
    if (!confirmed) return;

    isDisconnecting.value = true;
    try {
      // The guider stops before its camera goes away, so the guide camera is disconnected after the loop.
      let hasGuideCamera = false;
      for (const device of store.existingEquipmentList) {
        switch (device.apiName) {
          case 'camera':
            await apiService.cameraAction('disconnect');
            break;
          case 'guidecamera':
            hasGuideCamera = true;
            break;
          case 'mount':
            await apiService.mountAction('disconnect');
            break;
          case 'filter':
            await apiService.filterAction('disconnect');
            break;
          case 'focuser':
            await apiService.focusAction('disconnect');
            break;
          case 'rotator':
            await apiService.rotatorAction('disconnect');
            break;
          case 'guider':
            if (device.id === 'PHD2_Single') {
              try {
                await apiService.setPHD2StopGuiding();
              } catch (_) {
                /* not guiding */
              }
              await apiService.disconnectPHD2Equipment();
            }
            await apiService.guiderAction('disconnect');
            break;
          case 'safety':
            await apiService.safetyAction('disconnect');
            break;
          case 'flatdevice':
            await apiService.flatdeviceAction('disconnect');
            break;
          case 'dome':
            await apiService.domeAction('disconnect');
            break;
          case 'weather':
            await apiService.weatherAction('disconnect');
            break;
          case 'switch':
            await apiService.switchAction('disconnect');
            break;
        }
      }
      if (hasGuideCamera) {
        await apiService.guideCameraAction('disconnect');
      }
    } catch (error) {
      console.error(t('components.connectEquipment.disconnectAllError'), error);
    } finally {
      isDisconnecting.value = false;
    }
  }

  return {
    isConnecting,
    isDisconnecting,
    problemDevices,
    isNativeGuiderChoice,
    guideCameraSlot,
    equipmentToConnect,
    allConnected,
    hasAnyConnection,
    isDeviceConnected,
    isReallyConnected,
    connectBlockers,
    connectAll,
    retryDevice,
    disconnectAll,
  };
}
