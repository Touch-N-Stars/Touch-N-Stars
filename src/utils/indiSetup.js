// src/utils/indiSetup.js
//
// The pure parts of "set up a device via INDI" from the device dropdown: preparing and
// searching a driver list and grouping the dropdown entries. No store and no API here. Reading
// the device list of a driver rescan (evaluateIndiScan) lives in equipmentDevices.js, next to
// applyIndiDriver which needs it.
import { isHiddenIndiDriver, isIndiDevice, isUnlistedIndiDriver } from '@/utils/equipmentDevices';

// Value of the dropdown entry that opens the INDI setup dialog. Never a device Id or name.
export const INDI_SETUP_OPTION = '__tns_indi_setup__';

// The INDI label of this focuser driver says nothing about the Gemini focusers it serves.
const DRIVER_LABELS = {
  indi_myfocuserpro2_focus: 'Gemini / MyFocuserPro2',
};

export function indiDriverLabel(driver) {
  if (!driver) return '';
  return DRIVER_LABELS[driver.Name] || driver.Label || driver.Name;
}

/**
 * The driver list as the dialog shows it: hidden drivers dropped, the configured driver added
 * when PINS files it under another type (otherwise it would look as if no driver was set),
 * sorted by the label the user sees.
 */
export function prepareIndiDriverList(deviceType, drivers, currentDriver) {
  const list = (Array.isArray(drivers) ? drivers : []).filter(
    (driver) => driver?.Name && !isHiddenIndiDriver(deviceType, driver.Name)
  );
  if (isUnlistedIndiDriver(deviceType, currentDriver, list)) {
    list.push({ Name: currentDriver, Label: currentDriver });
  }
  return list.sort((a, b) => indiDriverLabel(a).localeCompare(indiDriverLabel(b)));
}

// Case, spaces, hyphens and underscores do not matter: "asi 2600" finds "ASI2600",
// "myfocuser" finds "indi_myfocuserpro2_focus".
function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\s\-_]+/g, '');
}

/**
 * Drivers whose label or driver name contains every word of the query. An empty query keeps
 * the whole list.
 */
export function searchIndiDrivers(drivers, query) {
  const words = String(query ?? '')
    .split(/\s+/)
    .map(normalize)
    .filter(Boolean);
  if (words.length === 0) return drivers;
  return drivers.filter((driver) => {
    const haystack = normalize(`${indiDriverLabel(driver)} ${driver.Label ?? ''} ${driver.Name}`);
    return words.every((word) => haystack.includes(word));
  });
}

/**
 * Splits a device list for the dropdown's groups: the INDI device(s) of the configured driver,
 * live or OFFLINE, and everything else (native drivers, Alpaca, "No device").
 */
export function groupDeviceOptions(devices) {
  const groups = { devices: [], indi: [] };
  for (const device of Array.isArray(devices) ? devices : []) {
    (isIndiDevice(device) ? groups.indi : groups.devices).push(device);
  }
  return groups;
}
