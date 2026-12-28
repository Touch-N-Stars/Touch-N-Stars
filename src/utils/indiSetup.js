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

/**
 * Whether a driver list comes from PINS' driver catalogue. Its drivers name all their device
 * types, so SHARED_INDI_DRIVERS is only needed for older plugins.
 */
export function isIndiCatalogue(drivers) {
  return Array.isArray(drivers) && drivers.some((driver) => Array.isArray(driver?.Types));
}

/** A catalogue driver whose device types are not known, for the group "Other drivers". */
export function isUntypedIndiDriver(driver) {
  return Array.isArray(driver?.Types) && driver.Types.length === 0;
}

/** Whether PINS says the driver is missing. Older plugins do not tell. */
export function isMissingIndiDriver(driver) {
  return driver?.Installed === false;
}

/**
 * What keeps INDI from working, out of the plugin's setup check: 'notInstalled', 'foreignServer',
 * 'failed' or null.
 */
export function indiSetupProblem(setup) {
  if (!setup) return null;
  if (!setup.ServerInstalled) return 'notInstalled';
  if (setup.ServerState === 'PortInUse') return 'foreignServer';
  // NotInstalled: installed meanwhile, but not started yet
  return ['Failed', 'NotInstalled'].includes(setup.ServerState) ? 'failed' : null;
}

/** The drivers a dropdown can offer for the type, out of a list with every driver. */
function offeredCatalogueDrivers(deviceType, catalogue) {
  return catalogue.filter(
    (driver) =>
      !isMissingIndiDriver(driver) &&
      (isUntypedIndiDriver(driver) || driver?.Types?.includes(deviceType))
  );
}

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
 * The entry of a configured driver that is not among the offered ones. With the catalogue it
 * tells a driver that serves other types from one that is no longer installed.
 */
export function unlistedIndiDriverEntry(driverName, drivers) {
  const known = (Array.isArray(drivers) ? drivers : []).find((d) => d?.Name === driverName);
  if (known) return known;
  const entry = { Name: driverName, Label: driverName };
  return isIndiCatalogue(drivers) ? { ...entry, Installed: false } : entry;
}

/**
 * The driver list as the dialog shows it: hidden drivers dropped, the configured driver added
 * when PINS files it under another type or no longer has it (otherwise it would look as if no
 * driver was set), sorted by the label the user sees. Drivers of plugged in devices come first,
 * those of unknown type last.
 */
export function prepareIndiDriverList(deviceType, drivers, currentDriver) {
  const all = Array.isArray(drivers) ? drivers : [];
  const offered = isIndiCatalogue(all) ? offeredCatalogueDrivers(deviceType, all) : all;
  const list = offered.filter(
    (driver) => driver?.Name && !isHiddenIndiDriver(deviceType, driver.Name)
  );
  if (isUnlistedIndiDriver(deviceType, currentDriver, list)) {
    list.push(unlistedIndiDriverEntry(currentDriver, all));
  }
  const rank = (driver) => (isUntypedIndiDriver(driver) ? 2 : driver.Detected ? 0 : 1);
  return list.sort(
    (a, b) => rank(a) - rank(b) || indiDriverLabel(a).localeCompare(indiDriverLabel(b))
  );
}

// Case, spaces, hyphens and underscores do not matter: "asi 2600" finds "ASI2600",
// "myfocuser" finds "indi_myfocuserpro2_focus".
function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\s\-_]+/g, '');
}

/**
 * Drivers whose label, driver name, models or manufacturers contain every word of the query. An
 * empty query keeps the whole list.
 */
export function searchIndiDrivers(drivers, query) {
  const words = String(query ?? '')
    .split(/\s+/)
    .map(normalize)
    .filter(Boolean);
  if (words.length === 0) return drivers;
  return drivers.filter((driver) => {
    const haystack = normalize(
      [
        indiDriverLabel(driver),
        driver.Label,
        driver.Name,
        ...(driver.Models ?? []),
        ...(driver.Manufacturer ?? []),
      ].join(' ')
    );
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
