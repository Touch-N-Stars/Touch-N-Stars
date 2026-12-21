// src/utils/deviceConnection.js
//
// Connecting one device. connectDevice() takes a picked device and is shared by the chain button
// of the device dropdown (selectDevices.vue), the retry of a failed device and the INDI setup
// dialog, so all run the same PINS workarounds. connectProfileDevice() connects what the profile
// holds, for "connect all" (useEquipmentConnection). Both leave the outcome in the
// deviceProblemStore, so a failure looks the same wherever the connect was started.
import { PowerBlocked } from '@/services/pinsPower';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useDeviceProblemStore } from '@/store/deviceProblemStore';
import { isBackendRefusal } from '@/utils/backendErrors';
import { checkMountConnectionPermission } from '@/utils/locationSyncUtils';
import {
  DEVICE_MAP,
  isIndiDevice,
  isOfflineDevice,
  redirectManualFilterWheel,
  reloadIndiDriver,
  resolveReloadedDevice,
  setProfileDevice,
} from '@/utils/equipmentDevices';
import apiPinsService from '@/services/apiPinsService';
import { isSerialBesideNativeOnStepX, sharesNativeOnStepXPort } from '@/utils/serialPorts';

// For the requests of an attempt whose failure ends up in the deviceProblemStore: the help at the
// device reports it, so the interceptor only logs it (errorHandler.js) and shows no toast.
const REPORTED_AT_DEVICE = { suppressErrorToast: true };

// Attempts by apiAction, so cancelDeviceConnect() can mark the one it aborts.
const runningAttempts = new Map();

function connectConfig(apiAction) {
  const attempt = runningAttempts.get(apiAction);
  if (!apiStore().isPINS || !attempt) return REPORTED_AT_DEVICE;
  return {
    ...REPORTED_AT_DEVICE,
    connectCancelled: () => attempt.cancelled || !useDeviceProblemStore().isCurrent(attempt),
  };
}

/** A connect that came to nothing without being an error: nobody is to be told about it. */
class ConnectCancelled extends Error {}

function requireConnected(response) {
  if (response?.Success) return;
  const error = new Error(response?.Error || 'Unknown connection error');
  // 499: aborted on app resume. The backend may well go on connecting; the event history tells.
  if (response?.Success === false && !isBackendRefusal(response)) {
    throw new ConnectCancelled(error.message);
  }
  // No HTTP answer at all (see failedRequestData): nothing is known about the device.
  error.noAnswer = /^Connection failed:/.test(response?.Error ?? '');
  throw error;
}

/**
 * Refuses an INDI OnStep connect over USB while the mount runs on pins' native OnStepX driver:
 * both would open the same port and the second one breaks the first. `device` is the picked
 * entry, or null for the device the profile holds.
 */
async function guardNativeOnStepXPort(apiAction, device) {
  if (device && !isIndiDevice(device)) return;
  const profile = apiStore().profileInfo ?? {};
  const settings = profile[DEVICE_MAP[apiAction]?.section];
  // Everything below asks the backend, so only in the rare case that it can matter at all
  if (!isSerialBesideNativeOnStepX(apiAction, settings, profile.TelescopeSettings)) return;
  // The profile keeps its INDI driver when an Alpaca or native device is picked; a device the
  // list does not show is taken as an INDI one.
  const deviceId = String(device ? device.Id : (settings?.Id ?? ''));
  if (!device && !(await profileDeviceIsIndi(apiAction, deviceId))) return;
  const driver = await runningIndiDriver(deviceId);
  if (!sharesNativeOnStepXPort(apiAction, settings, profile.TelescopeSettings, driver)) return;
  const error = new Error('The OnStepX mount holds the USB port; connect over the network');
  error.problemKind = 'onstepPort';
  throw error;
}

async function profileDeviceIsIndi(apiAction, deviceId) {
  const response = await apiService[apiAction]('list-devices', REPORTED_AT_DEVICE);
  const list = Array.isArray(response?.Response) ? response.Response : [];
  const entry = list.find((d) => String(d?.Id) === deviceId);
  return !entry || isIndiDevice(entry);
}

// The executable of the INDI driver running the device (its INDI name is the device Id), or ''
// while no driver serves it.
async function runningIndiDriver(deviceId) {
  const response = await apiPinsService.getINDIProperties(deviceId);
  const list = Array.isArray(response?.Response) ? response.Response : [];
  return list.find((snapshot) => snapshot?.Device === deviceId)?.DriverExec ?? '';
}

/**
 * Runs one connect attempt and records how it ended. `run` resolves to { status, device } or
 * throws; an attempt that was cancelled meanwhile resolves to { status: 'cancelled' }.
 */
async function recordAttempt(apiAction, device, run) {
  const problems = useDeviceProblemStore();
  const attempt = problems.begin(apiAction);
  runningAttempts.set(apiAction, attempt);
  try {
    const result = await run();
    if (result.status === 'connected') problems.succeed(attempt);
    else if (result.status === 'notFound' && !attempt.cancelled) {
      problems.fail(attempt, { kind: 'notFound', device: result.device });
    } else problems.cancel(attempt);
    return attempt.cancelled && result.status !== 'connected'
      ? { ...result, status: 'cancelled' }
      : result;
  } catch (error) {
    // The connection to the backend is gone: the reconnect screen says so, not every device.
    if (error instanceof PowerBlocked) {
      problems.cancel(attempt);
      return { status: 'cancelled', powerBlocked: true, device };
    }
    const backendGone = error.noAnswer && !apiStore().isBackendReachable;
    if (attempt.cancelled || backendGone || error instanceof ConnectCancelled) {
      problems.cancel(attempt);
      return { status: 'cancelled', device };
    }
    problems.fail(attempt, {
      kind: error.problemKind ?? (error.noAnswer ? 'noAnswer' : 'failed'),
      // The help of a problem the app detected itself says everything; no backend answer to show
      detail: error.problemKind ? '' : error.message,
      device: error.device ?? device,
    });
    throw error;
  } finally {
    if (runningAttempts.get(apiAction) === attempt) runningAttempts.delete(apiAction);
  }
}

/**
 * Connects the device the profile holds for `apiAction` (without ?to=).
 *
 * @param {string} apiAction
 * @param {{ confirm?: () => Promise<boolean> }} [options] asked after the backend accepted the
 *   connect; false means the device did not come up after all
 * @returns {Promise<{ status: 'connected'|'cancelled' }>} throws when the connect fails
 */
export function connectProfileDevice(apiAction, { confirm = async () => true } = {}) {
  return recordAttempt(apiAction, null, async () => {
    await guardNativeOnStepXPort(apiAction, null);
    requireConnected(await apiService[apiAction]('connect', connectConfig(apiAction)));
    if (!(await confirm())) throw new Error('The device did not report as connected');
    return { status: 'connected' };
  });
}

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
 *   indi?: boolean }>} `cancelled`: declined or aborted, no error. `notFound`: an OFFLINE device
 *   did not come back; `device` is the placeholder then and `indi` says whether its driver was
 *   restarted. Throws when the backend refuses the connect.
 */
export function connectDevice(apiAction, device, options) {
  return recordAttempt(apiAction, device, () => connectPicked(apiAction, device, options));
}

async function connectPicked(
  apiAction,
  device,
  { t, refreshDevices, onRecovering = () => {}, confirmMount = checkMountConnectionPermission }
) {
  let target = device;
  let deviceId = String(device?.Id ?? '');

  await guardNativeOnStepXPort(apiAction, target);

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
  const response = await apiService[apiAction](
    'connect?to=' + encodeURIComponent(deviceId),
    connectConfig(apiAction)
  );
  if (deviceId === 'PHD2_Single' && response?.StatusCode !== 499) {
    // Once the guider is connected no help shows up, so a failure here needs its toast.
    await apiService.connectPHD2({ quiet: !response?.Success });
  }
  try {
    requireConnected(response);
  } catch (error) {
    // Not the placeholder the attempt started with
    error.device = target;
    throw error;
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
      await apiService[apiAction]('rescan', REPORTED_AT_DEVICE);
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
  // Marked first: the aborted connect may answer before the cancel request does.
  const attempt = runningAttempts.get(apiAction);
  if (attempt) attempt.cancelled = true;
  const response = await apiService[cancelAction]();
  if (attempt && isBackendRefusal(response)) attempt.cancelled = false;
}
