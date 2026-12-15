// src/utils/equipmentDevices.js
import { apiStore } from '@/store/store';
import apiService from '@/services/apiService';
import { useEquipmentStore } from '@/store/equipmentStore';
import { isNativeOnStepX } from '@/utils/serialPorts';

/**
 * Everything that maps an equipment apiAction onto the device behind it: where its
 * selection lives in the profile, which rescan key it uses, and whether it can be driven
 * by an INDI driver.
 */

// apiAction -> profile section, equipmentStore.rescanTrigger key, profile field holding the
// selected device, whether the device can run through an INDI driver and, if so, its device
// type for apiPinsService.getINDIDeviceList().
// The guider is the only one whose selection is not stored under `Id`.
export const DEVICE_MAP = {
  cameraAction: {
    section: 'CameraSettings',
    rescanKey: 'camera',
    idKey: 'Id',
    indi: true,
    indiType: 'camera',
  },
  // PINS only: the profile of official NINA has no GuideCameraSettings.
  guideCameraAction: {
    section: 'GuideCameraSettings',
    rescanKey: 'guideCamera',
    idKey: 'Id',
    indi: true,
    indiType: 'camera',
  },
  mountAction: {
    section: 'TelescopeSettings',
    rescanKey: 'mount',
    idKey: 'Id',
    indi: true,
    indiType: 'telescope',
  },
  focusAction: {
    section: 'FocuserSettings',
    rescanKey: 'focus',
    idKey: 'Id',
    indi: true,
    indiType: 'focuser',
  },
  filterAction: {
    section: 'FilterWheelSettings',
    rescanKey: 'filter',
    idKey: 'Id',
    indi: true,
    indiType: 'filterwheel',
  },
  rotatorAction: {
    section: 'RotatorSettings',
    rescanKey: 'rotator',
    idKey: 'Id',
    indi: true,
    indiType: 'rotator',
  },
  switchAction: {
    section: 'SwitchSettings',
    rescanKey: 'switch',
    idKey: 'Id',
    indi: true,
    indiType: 'switches',
  },
  weatherAction: {
    section: 'WeatherDataSettings',
    rescanKey: 'weather',
    idKey: 'Id',
    indi: true,
    indiType: 'weather',
  },
  flatdeviceAction: {
    section: 'FlatDeviceSettings',
    rescanKey: 'flatdevice',
    idKey: 'Id',
    indi: true,
    indiType: 'flatpanel',
  },
  domeAction: {
    section: 'DomeSettings',
    rescanKey: 'dome',
    idKey: 'Id',
    indi: true,
    indiType: 'dome',
  },
  safetyAction: {
    section: 'SafetyMonitorSettings',
    rescanKey: 'safety',
    idKey: 'Id',
    indi: true,
    indiType: 'safetymonitor',
  },
  guiderAction: {
    section: 'GuiderSettings',
    rescanKey: 'guider',
    idKey: 'GuiderName',
    indi: false,
  },
};

// existingEquipmentList (store.getExistingEquipment) names the focuser 'focuser', while the
// rescan key is 'focus' — so this cannot be derived from DEVICE_MAP alone.
const API_NAME_TO_ACTION = {
  camera: 'cameraAction',
  guidecamera: 'guideCameraAction',
  mount: 'mountAction',
  focuser: 'focusAction',
  filter: 'filterAction',
  rotator: 'rotatorAction',
  switch: 'switchAction',
  weather: 'weatherAction',
  flatdevice: 'flatdeviceAction',
  dome: 'domeAction',
  safety: 'safetyAction',
  guider: 'guiderAction',
};

export function apiActionForApiName(apiName) {
  return API_NAME_TO_ACTION[apiName] || null;
}

/**
 * Writes the selected device into the profile, the way NINA's own device dropdowns do.
 * Without this the selection would only ever live in the component and get overwritten by
 * the next device list refresh — which also made 'No device' impossible to choose.
 */
export async function setProfileDevice(apiAction, deviceId) {
  const mapping = DEVICE_MAP[apiAction];
  if (!mapping) return false;

  const store = apiStore();
  await apiService.profileChangeValue(`${mapping.section}-${mapping.idKey}`, deviceId);
  await store.fetchProfilInfos();
  return true;
}

/**
 * Puts an INDI device on a fixed serial port: serial mode, the port, auto search off. Auto
 * search would make the driver ignore the port and probe every adapter itself. The driver reads
 * these values on its next connect only, so callers offer this for disconnected devices.
 * Sends no command to the hardware.
 *
 * @returns {Promise<boolean>} true when NINA took all three values.
 */
export async function assignSerialPort(apiAction, portPath) {
  const mapping = DEVICE_MAP[apiAction];
  if (!mapping?.indi || !portPath) return false;

  const store = apiStore();
  // pins' own OnStepX driver has a single port setting of its own and no auto search.
  const writes = isNativeOnStepX(apiAction, store.profileInfo?.[mapping.section])
    ? [['SerialPort', portPath]]
    : [
        ['IndiConnectionMode', 'CONNECTION_SERIAL'],
        ['IndiPort', portPath],
        ['IndiAutoSearch', false],
      ];
  let ok = true;
  // One after the other: NINA saves the profile on every change.
  for (const [key, value] of writes) {
    const response = await apiService.profileChangeValue(`${mapping.section}-${key}`, value);
    if (response?.Success !== true) ok = false;
  }
  await store.fetchProfilInfos();
  return ok;
}

/**
 * INDI drivers enumerate their hardware only once, at driver start. A device that gets
 * powered up afterwards (the usual case when a power box switches its ports) is therefore
 * invisible to the already running driver, and PINS lists it from the profile cache with
 * `Category: 'OFFLINE'`. Connecting to such an entry always fails; the only way out is to
 * restart the driver, which is what users currently do by hand in the INDI setup dialog.
 */

/**
 * A device PINS remembers from the profile but cannot see on the INDI server.
 */
export function isOfflineDevice(device) {
  if (!device) return false;
  if (device.Category === 'OFFLINE') return true;
  // Fallback in case the category is not set but the label still carries the marker.
  return typeof device.DisplayName === 'string' && device.DisplayName.endsWith('(OFFLINE)');
}

const OFFLINE_SUFFIX = /\s*\(OFFLINE\)\s*$/;

/**
 * A device served by an INDI driver, live or as OFFLINE placeholder. OFFLINE alone says nothing:
 * PINS marks every profile device it cannot see that way, an Alpaca device whose server is down
 * as well. Only the '(INDI)' in the name tells an INDI placeholder apart.
 */
export function isIndiDevice(device) {
  if (!device) return false;
  if (device.Category === 'INDI') return true;
  return isOfflineDevice(device) && /\(INDI\)/.test(String(device.DisplayName ?? ''));
}

// Id of the "No device" entry every device list but the guider's carries.
export const NO_DEVICE_ID = 'No_Device';

/**
 * Finds the real device that replaced an OFFLINE placeholder after a driver reload.
 *
 * The placeholder is synthesized by PINS from the profile, so its Id is whatever the profile
 * happened to store — the restarted driver derives the Id from the INDI device name and may
 * well produce a different one. Connecting with the stale Id would fail exactly like before
 * the reload.
 *
 * Matches on the Id first, then on the DisplayName without the '(OFFLINE)' marker
 * ('X (INDI) (OFFLINE)' becomes 'X (INDI)'). Deliberately does not fall back to "the only
 * INDI device in the list": with two devices of the same type that would silently connect
 * something the user never picked.
 *
 * @returns the matching device, or null when it did not come back.
 */
export function resolveReloadedDevice(offlineEntry, devices) {
  if (!offlineEntry || !Array.isArray(devices)) return null;

  const byId = devices.find((d) => String(d.Id) === String(offlineEntry.Id));
  if (byId) return isOfflineDevice(byId) ? null : byId;

  if (typeof offlineEntry.DisplayName !== 'string') return null;
  const name = offlineEntry.DisplayName.replace(OFFLINE_SUFFIX, '');
  if (!name) return null;

  const byName = devices.find((d) => d.DisplayName === name);
  // A match that is still OFFLINE means the reload changed nothing — the hardware really is
  // missing, so this counts as unresolved rather than as something to connect to.
  if (!byName || isOfflineDevice(byName)) return null;
  return byName;
}

/**
 * Returns the configured INDI driver for an apiAction, or null when the device is not
 * INDI-backed (no mapping, no INDI support, no driver, or explicitly 'None').
 */
export function getIndiDriver(apiAction) {
  const mapping = DEVICE_MAP[apiAction];
  if (!mapping || !mapping.indi) return null;
  const store = apiStore();
  const driver = store.profileInfo?.[mapping.section]?.IndiDriver;
  if (!driver || driver === 'None') return null;
  return driver;
}

/**
 * Restarts the INDI driver of a device by unloading it and loading it again — the same
 * sequence a driver change runs, just applied twice.
 *
 * Deliberately does not call equipmentStore.triggerRescan(): that would push the calling
 * selectDevices instance into a concurrent rescan and clash with its fetch generation.
 * Callers refresh their own list afterwards.
 *
 * @returns {Promise<boolean>} true when a reload actually ran.
 */
export async function reloadIndiDriver(apiAction) {
  const mapping = DEVICE_MAP[apiAction];
  const driver = getIndiDriver(apiAction);
  if (!driver) return false;

  const store = apiStore();
  const settingPath = `${mapping.section}-IndiDriver`;

  await apiService.profileChangeValue(settingPath, 'None');
  await apiService[apiAction]('list-devices');
  await apiService.profileChangeValue(settingPath, driver);
  await apiService[apiAction]('list-devices');
  await store.fetchProfilInfos();

  console.log('[equipmentDevices] reloaded', driver, 'for', apiAction);
  return true;
}

// PINS has two camera slots, and both pick from the same camera drivers. A driver serving two
// cameras (two ZWO cameras on indi_asi_ccd) lists both in either slot.
const OTHER_CAMERA_SLOT = {
  cameraAction: 'guideCameraAction',
  guideCameraAction: 'cameraAction',
};

export function otherCameraSlot(apiAction) {
  return OTHER_CAMERA_SLOT[apiAction] || null;
}

/**
 * Device Ids this slot must never get automatically: the device the other camera slot has in
 * the profile. Empty for every device type but the two cameras.
 */
export function excludedDeviceIds(apiAction) {
  const other = otherCameraSlot(apiAction);
  if (!other) return [];
  const { section, idKey } = DEVICE_MAP[other];
  const id = apiStore().profileInfo?.[section]?.[idKey];
  return id ? [String(id)] : [];
}

/**
 * What a driver rescan brought, for the next step of the dialog.
 *
 * - `one`: exactly one live INDI device that is free to use - it can be selected and connected.
 * - `several`: more than one - the user picks.
 * - `taken`: the only live device(s) are already used by the other camera slot; they are listed
 *   in `taken`.
 * - `offline`: only the profile's OFFLINE placeholder - the hardware was not seen by the driver.
 * - `none`: nothing at all.
 *
 * @param {Array} devices the device list of the rescan
 * @param {{ excludeIds?: Array<string> }} [options] Ids that must never be picked for this slot
 * @returns {{ status: string, candidates: Array, taken?: Array }}
 */
export function evaluateIndiScan(devices, { excludeIds = [] } = {}) {
  const list = Array.isArray(devices) ? devices : [];
  const excluded = new Set(excludeIds.filter(Boolean).map(String));
  const live = list.filter((d) => d?.Category === 'INDI' && !isOfflineDevice(d));
  const candidates = live.filter((d) => !excluded.has(String(d.Id)));

  if (candidates.length === 1) return { status: 'one', candidates };
  if (candidates.length > 1) return { status: 'several', candidates };
  if (live.length > 0) return { status: 'taken', candidates, taken: live };
  if (list.some((d) => isOfflineDevice(d) && isIndiDevice(d))) {
    return { status: 'offline', candidates };
  }
  return { status: 'none', candidates };
}

function profileDeviceEntry(apiAction, devices) {
  const { section, idKey } = DEVICE_MAP[apiAction];
  const id = apiStore().profileInfo?.[section]?.[idKey];
  if (!id) return null;
  return devices.find((d) => String(d.Id) === String(id)) ?? null;
}

/**
 * Switches a device to another INDI driver and selects the device that driver brings.
 *
 * Only `rescan` starts the new driver - `list-devices` keeps answering with the cached list
 * of the old one (checked on PINS 2026-11). After the rescan the profile still points at the
 * old driver's device, which PINS then lists as OFFLINE; so the new driver's device is
 * written into the profile here. Only when exactly one live INDI device shows up: PINS runs
 * one INDI driver per device type, so that one is the new driver's. With several, guessing
 * could pick something the user never chose, so the selection is left to them. The device of
 * the other camera slot never counts (see excludedDeviceIds).
 *
 * Removing the driver ('None') moves a selection of its device to "No device".
 *
 * Unlike reloadIndiDriver this does trigger the rescan signal: the caller is not a
 * selectDevices instance, and any open device list has to show the new device.
 *
 * @returns {Promise<{ deviceId: string|null, deviceCount: number, scan: { status: string,
 *   candidates: Array } }>} the device written into the profile, if any, how many usable INDI
 *   devices the rescan found, and the full evaluation (see evaluateIndiScan)
 */
export async function applyIndiDriver(apiAction, driverName) {
  const mapping = DEVICE_MAP[apiAction];
  if (!mapping || !mapping.indi) throw new Error(`No INDI device type for ${apiAction}`);

  const changed = await apiService.profileChangeValue(`${mapping.section}-IndiDriver`, driverName);
  if (changed && changed.Success === false) {
    throw new Error(changed.Error || 'Profile change failed');
  }

  const scan = await apiService[apiAction]('rescan');
  const devices = Array.isArray(scan?.Response) ? scan.Response : [];
  const result = evaluateIndiScan(devices, { excludeIds: excludedDeviceIds(apiAction) });

  let deviceId = null;
  if (driverName !== 'None' && result.status === 'one') {
    deviceId = String(result.candidates[0].Id);
    // setProfileDevice also refreshes the profile.
    await setProfileDevice(apiAction, deviceId);
  } else if (driverName === 'None' && isIndiDevice(profileDeviceEntry(apiAction, devices))) {
    // Without a driver its device can only turn OFFLINE; a native or Alpaca pick stays.
    await setProfileDevice(apiAction, NO_DEVICE_ID);
  } else {
    await apiStore().fetchProfilInfos();
  }

  useEquipmentStore().triggerRescan(mapping.rescanKey);
  return { deviceId, deviceCount: result.candidates.length, scan: result };
}

// NINA's built-in manual filter wheel. It prompts through MyMessageBox, which PINS forwards
// to the app's message box modal — so this is the one manual wheel that actually asks the
// user to swap the filter.
export const MANUAL_FILTER_WHEEL_ID = 'Manual Filter Wheel';

// The INDI counterpart. It never opens a dialog: it parks FILTER_SLOT in Busy and waits for
// someone to press its CONFIRM_FILTER_SET switch, which nothing in NINA or the app does. The
// filter change then hangs until the move times out. The plugin server lists it under the
// same label as NINA's wheel, so the app hides it and redirects existing selections.
export const INDI_MANUAL_WHEEL_DRIVER = 'indi_manual_wheel';

// INDI drivers the app does not offer, per getINDIDeviceList device type. Gemini focusers
// run through indi_myfocuserpro2_focus (renamed 'Gemini / MyFocuserPro2' in the dropdowns).
const HIDDEN_INDI_DRIVERS = {
  filterwheel: [INDI_MANUAL_WHEEL_DRIVER],
  focuser: ['indi_gemini_focus'],
};

export function isHiddenIndiDriver(deviceType, driverName) {
  return (HIDDEN_INDI_DRIVERS[deviceType] || []).includes(driverName);
}

/**
 * Whether a dropdown has to add the configured driver itself: the pinsdaemon files some drivers
 * under another type (see driverListTypes in deviceDriverCatalog.js), and a select without the
 * matching option would look as if no driver was set.
 */
export function isUnlistedIndiDriver(deviceType, driverName, drivers) {
  if (!driverName || driverName === 'None' || isHiddenIndiDriver(deviceType, driverName)) {
    return false;
  }
  return !(drivers ?? []).some((driver) => driver.Name === driverName);
}

/**
 * Swaps a configured INDI manual wheel for NINA's built-in one before a connect: unloads
 * the driver, refreshes the device list and writes the new Id into the profile. Triggered by
 * the profile's IndiDriver or, when the profile was already cleared, by the selected device's
 * DriverInfo.
 *
 * Like reloadIndiDriver, this does not call equipmentStore.triggerRescan(); callers refresh
 * their own list.
 *
 * @returns {Promise<string|null>} the new device Id, or null when nothing had to change.
 */
export async function redirectManualFilterWheel(device = null) {
  const isIndiManualWheel =
    getIndiDriver('filterAction') === INDI_MANUAL_WHEEL_DRIVER ||
    device?.DriverInfo === INDI_MANUAL_WHEEL_DRIVER;
  if (!isIndiManualWheel) return null;

  const { section } = DEVICE_MAP.filterAction;
  await apiService.profileChangeValue(`${section}-IndiDriver`, 'None');
  await apiService.filterAction('list-devices');
  await setProfileDevice('filterAction', MANUAL_FILTER_WHEEL_ID);

  console.log(
    '[equipmentDevices] redirected',
    INDI_MANUAL_WHEEL_DRIVER,
    'to',
    MANUAL_FILTER_WHEEL_ID
  );
  return MANUAL_FILTER_WHEEL_ID;
}

/**
 * Why PHD2 cannot be connected yet, as i18n keys (empty when it can). In PINS, PHD2 needs the
 * connected mount (pulse guiding goes through it) and a validated guide camera before connect.
 * Shared by the equipment page and the setup wizard so both gate the same way.
 */
export function phd2ConnectBlockers({ selectedGuider, isPINS, mountConnected, guidecamOk }) {
  if (selectedGuider !== 'PHD2' || !isPINS) return [];
  const blockers = [];
  if (!mountConnected) blockers.push('components.connectEquipment.guider.mountRequired');
  if (!guidecamOk) blockers.push('components.connectEquipment.guider.guideCamRequired');
  return blockers;
}
