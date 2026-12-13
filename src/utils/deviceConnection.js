// src/utils/deviceConnection.js
//
// Connecting one picked device, shared by the chain button of the device dropdown
// (selectDevices.vue) and the INDI setup dialog, so both run the same PINS workarounds.
// "Connect all" (useEquipmentConnection) connects without ?to= and keeps its own loop.
import apiService from '@/services/apiService';
import { checkMountConnectionPermission } from '@/utils/locationSyncUtils';
import {
  isIndiDevice,
  isOfflineDevice,
  redirectManualFilterWheel,
  reloadIndiDriver,
  resolveReloadedDevice,
  setProfileDevice,
} from '@/utils/equipmentDevices';

/**
 * Connects `device` for `apiAction`.
 *
 * Before the connect:
 * - the mount asks for the location sync permission; declining connects nothing,
 * - the INDI manual filter wheel is swapped for NINA's built-in one,
 * - an OFFLINE device is looked for again and resolved to the device that came back (whose Id
 *   may differ, so it is written into the profile): an INDI device by restarting its driver,
 *   any other (Alpaca, a native driver) by a rescan of its device type. The guider is left
 *   alone - PHD2 shows as OFFLINE while it is not running, and the connect may start it.
 *
 * @param {string} apiAction e.g. 'cameraAction'
 * @param {object} device the picked entry of the device list ({ Id, DisplayName, ... })
 * @param {object} options
 * @param {Function} options.t vue-i18n translate, for the mount permission dialog
 * @param {() => Promise<Array>} options.refreshDevices fetches the device list again and returns
 *   it; the caller's list is refreshed that way as well
 * @param {(kind: 'indi'|'rescan'|null) => void} [options.onRecovering] told while an OFFLINE
 *   device is looked for again ('indi': driver restart, 'rescan': device search) and when that
 *   is over (null)
 * @param {(t: Function) => Promise<boolean>} [options.confirmMount] replaces the location sync
 *   permission check (tests)
 * @returns {Promise<{ status: 'connected'|'cancelled'|'notFound', device: object,
 *   indi?: boolean }>} `notFound`: an OFFLINE device did not come back; `device` is the
 *   placeholder then and `indi` says whether its driver was restarted. Throws when the backend
 *   refuses the connect.
 */
export async function connectDevice(
  apiAction,
  device,
  { t, refreshDevices, onRecovering = () => {}, confirmMount = checkMountConnectionPermission }
) {
  let target = device;
  let deviceId = String(device?.Id ?? '');

  if (apiAction === 'mountAction' && !(await confirmMount(t))) {
    return { status: 'cancelled', device: target };
  }

  // The INDI manual wheel never shows the filter change prompt (see equipmentDevices.js), so a
  // selection of it is swapped for NINA's built-in manual wheel before connecting.
  if (apiAction === 'filterAction') {
    try {
      const redirected = await redirectManualFilterWheel(target);
      if (redirected) {
        const devices = await refreshDevices();
        deviceId = redirected;
        target = devices.find((d) => String(d.Id) === redirected) || target;
      }
    } catch (err) {
      // Fall through to the connect attempt; its error reports the failure.
      console.warn('[deviceConnection] manual filter wheel redirect failed:', err);
    }
  }

  // A device PINS reports as OFFLINE can never be connected under the Id PINS remembered.
  if (isOfflineDevice(target) && apiAction !== 'guiderAction') {
    const recovered = await recoverOfflineDevice(apiAction, target, deviceId, {
      refreshDevices,
      onRecovering,
    });
    if (recovered.status === 'notFound') return recovered;
    target = recovered.device;
    deviceId = String(target.Id ?? deviceId);
  }

  console.log('[deviceConnection] connect', apiAction, 'to', target?.DisplayName, 'ID:', deviceId);
  const response = await apiService[apiAction]('connect?to=' + encodeURIComponent(deviceId));
  if (deviceId === 'PHD2_Single') {
    await apiService.connectPHD2();
  }
  if (!response?.Success) {
    throw new Error(response?.Error || 'Unknown connection error');
  }
  return { status: 'connected', device: target };
}

/**
 * Looks for an OFFLINE device again.
 *
 * INDI: the driver was started before the hardware had power (typically a power box port) and
 * never saw it; restarting the driver makes it appear. Anything else (an Alpaca server that was
 * down, a camera plugged in later): a rescan finds it, list-devices keeps answering OFFLINE.
 * Restarting an INDI driver of the same type would not help there and only cost time.
 *
 * @returns {Promise<{ status: 'found'|'notFound', device: object, indi: boolean }>}
 */
async function recoverOfflineDevice(apiAction, offlineEntry, deviceId, options) {
  const { refreshDevices, onRecovering } = options;
  const indi = isIndiDevice(offlineEntry);
  onRecovering(indi ? 'indi' : 'rescan');
  try {
    if (indi) {
      // Without a configured driver there is nothing to restart; the connect reports the error.
      if (!(await reloadIndiDriver(apiAction))) {
        return { status: 'found', device: offlineEntry, indi };
      }
    } else {
      await apiService[apiAction]('rescan');
    }
    const resolved = resolveReloadedDevice(offlineEntry, await refreshDevices());
    // Connecting with the placeholder's Id would just reproduce the original failure.
    if (!resolved) return { status: 'notFound', device: offlineEntry, indi };
    if (String(resolved.Id) !== deviceId) {
      // A restarted INDI driver derives the Id from the INDI device name, so it can differ from
      // what the profile stored. Write it back, otherwise connectAll - which connects without
      // ?to= - would keep using the dead Id.
      await setProfileDevice(apiAction, String(resolved.Id));
    }
    return { status: 'found', device: resolved, indi };
  } catch (err) {
    // Fall through to the connect attempt; its error reports the failure.
    console.warn('[deviceConnection] looking for the OFFLINE device again failed:', err);
    return { status: 'found', device: offlineEntry, indi };
  } finally {
    onRecovering(null);
  }
}

/** Aborts a running connect of `apiAction` (PINS offers that, NINA does not). */
export async function cancelDeviceConnect(apiAction) {
  const cancelAction = apiAction.replace('Action', 'CancelConnect');
  if (!apiService[cancelAction]) {
    throw new Error(`Invalid API method: ${cancelAction}`);
  }
  await apiService[cancelAction]();
}
