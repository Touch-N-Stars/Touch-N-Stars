// src/utils/deviceConnection.js
//
// Connecting one picked device, shared by the chain button of the device dropdown
// (selectDevices.vue) and the INDI setup dialog, so both run the same PINS workarounds.
// "Connect all" (useEquipmentConnection) connects without ?to= and keeps its own loop.
import apiService from '@/services/apiService';
import { checkMountConnectionPermission } from '@/utils/locationSyncUtils';
import {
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
 * - an OFFLINE INDI device gets its driver restarted and is resolved to the device that came
 *   back (whose Id may differ, so it is written into the profile).
 *
 * @param {string} apiAction e.g. 'cameraAction'
 * @param {object} device the picked entry of the device list ({ Id, DisplayName, ... })
 * @param {object} options
 * @param {Function} options.t vue-i18n translate, for the mount permission dialog
 * @param {() => Promise<Array>} options.refreshDevices fetches the device list again and returns
 *   it; the caller's list is refreshed that way as well
 * @param {(reloading: boolean) => void} [options.onReloading] told while an INDI driver restarts
 * @param {(t: Function) => Promise<boolean>} [options.confirmMount] replaces the location sync
 *   permission check (tests)
 * @returns {Promise<{ status: 'connected'|'cancelled'|'notFound', device: object }>}
 *   `notFound`: an OFFLINE device did not come back after the driver restart; `device` is the
 *   placeholder then. Throws when the backend refuses the connect.
 */
export async function connectDevice(
  apiAction,
  device,
  { t, refreshDevices, onReloading = () => {}, confirmMount = checkMountConnectionPermission }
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

  // A device PINS reports as OFFLINE can never be connected: its INDI driver was started before
  // the hardware had power (typically a power box port) and therefore never saw it. Restarting
  // the driver is what makes it appear.
  if (isOfflineDevice(target)) {
    const offlineEntry = target;
    onReloading(true);
    try {
      if (await reloadIndiDriver(apiAction)) {
        const resolved = resolveReloadedDevice(offlineEntry, await refreshDevices());
        // Connecting with the placeholder's Id would just reproduce the original failure.
        if (!resolved) return { status: 'notFound', device: offlineEntry };
        target = resolved;
        if (String(resolved.Id) !== deviceId) {
          // The restarted driver derives the Id from the INDI device name, so it can differ
          // from what the profile stored. Write it back, otherwise connectAll - which connects
          // without ?to= - would keep using the dead Id.
          deviceId = String(resolved.Id);
          await setProfileDevice(apiAction, deviceId);
        }
      }
    } catch (err) {
      // Fall through to the connect attempt; its error reports the failure.
      console.warn('[deviceConnection] INDI driver reload failed:', err);
    } finally {
      onReloading(false);
    }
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

/** Aborts a running connect of `apiAction` (PINS offers that, NINA does not). */
export async function cancelDeviceConnect(apiAction) {
  const cancelAction = apiAction.replace('Action', 'CancelConnect');
  if (!apiService[cancelAction]) {
    throw new Error(`Invalid API method: ${cancelAction}`);
  }
  await apiService[cancelAction]();
}
