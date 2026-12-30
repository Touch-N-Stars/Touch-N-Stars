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
 * INDI drivers that also serve another device type than the one PINS files them under, per
 * target type and the list PINS files them in. INDI's drivers.xml puts every driver into one
 * group only, so the UPB's focuser or OnStep's focuser and rotator never show up in the focuser
 * or rotator list. NINA on PINS runs one driver for several device types at once (INDIClient
 * keeps a driver loaded while another type still uses it) and finds the devices by their INDI
 * interface, so picking the same driver there is all it takes.
 *
 * Checked against the setDriverInterface() calls in indilib/indi and indi-3rdparty (2026-12-20).
 * NINA matches: focuser FOCUSER_INTERFACE, rotator ROTATOR_INTERFACE, weather WEATHER_INTERFACE,
 * switch AUX_INTERFACE. Left out on purpose: flat panels that also report AUX (not a switch to
 * the user) and simulators. Some drivers only report the extra interface once they are connected
 * (OnStep's rotator, the Celestron focuser), so their device appears after the mount is
 * connected and the list is scanned again. With pins' native OnStepX mount the OnStep driver may
 * only connect over the network (sharesNativeOnStepXPort in serialPorts.js).
 */
export const SHARED_INDI_DRIVERS = Object.freeze({
  focuser: {
    switches: [
      'indi_pegasus_upb',
      'indi_pegasus_upb3',
      'indi_pegasus_ppba',
      'indi_astrolink4mini2',
    ],
    telescope: [
      'indi_lx200_OnStep',
      'indi_lx200_proxisky',
      'indi_lx200_OpenAstroTech',
      'indi_celestron_gps',
      'indi_lx200classic',
      'indi_lx200autostar',
      'indi_lx200gps',
      'indi_lx200_16',
      'indi_lx200generic',
      'indi_lx200gotonova',
      'indi_ioptronHC8406',
    ],
  },
  rotator: {
    telescope: ['indi_lx200_OnStep', 'indi_lx200_proxisky'],
    focuser: ['indi_esattoarco_focus', 'indi_integra_focus'],
  },
  weather: {
    switches: [
      'indi_pegasus_upb',
      'indi_pegasus_upb3',
      'indi_pegasus_ppb',
      'indi_pegasus_ppba',
      'indi_pegasus_spb',
      'indi_celestron_dewpower',
      'indi_myDewControllerPro',
      'indi_terrans_powerboxpro_v2',
      'indi_wandererbox_plus_v3',
      'indi_wandererbox_pro_v3',
    ],
    flatpanel: ['indi_pegasus_flatmaster_neo'],
    telescope: ['indi_lx200_OnStep', 'indi_lx200_proxisky'],
  },
  switches: {
    weather: ['indi_usbdewpoint', 'indi_planewave_deltat'],
  },
});

/** The other driver lists a dropdown for this device type has to read as well. */
export function sharedIndiDriverTypes(deviceType) {
  return Object.keys(SHARED_INDI_DRIVERS[deviceType] ?? {});
}

/**
 * The device type's own driver list plus the drivers of SHARED_INDI_DRIVERS found in the other
 * lists. Only drivers PINS actually lists are added, so a driver that is not installed stays
 * out. A driver already in the own list is not added twice.
 */
export function addSharedIndiDrivers(deviceType, drivers, listsByType) {
  const result = Array.isArray(drivers) ? [...drivers] : [];
  const names = new Set(result.map((driver) => driver?.Name));
  for (const [sourceType, wanted] of Object.entries(SHARED_INDI_DRIVERS[deviceType] ?? {})) {
    for (const driver of listsByType?.[sourceType] ?? []) {
      if (driver?.Name && wanted.includes(driver.Name) && !names.has(driver.Name)) {
        names.add(driver.Name);
        result.push(driver);
      }
    }
  }
  return result;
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
