// src/utils/indiDriverList.js
//
// Loading the INDI driver list a driver dropdown offers for one device type. The pure parts
// (which drivers serve several types) live in indiSetup.js.
import apiPinsService from '@/services/apiPinsService';
import { addSharedIndiDrivers, isIndiCatalogue, sharedIndiDriverTypes } from '@/utils/indiSetup';

async function readDriverList(deviceType) {
  const list = await apiPinsService.getINDIDeviceList(deviceType, { all: true });
  if (!Array.isArray(list?.Response)) throw new Error(list?.Error || 'no driver list');
  return list.Response;
}

/**
 * The drivers for prepareIndiDriverList. From PINS' driver catalogue that is every driver with
 * its types. An older plugin only has a list per type: then it is the one of the device type plus
 * the drivers filed under another type that serve this one too (the UPB's focuser, OnStep's
 * focuser and rotator, ...).
 *
 * Throws when the device type's own list cannot be read. A missing other list only costs its
 * shared drivers.
 */
export async function fetchIndiDriverList(deviceType) {
  const own = await readDriverList(deviceType);
  if (isIndiCatalogue(own)) return own;

  const otherTypes = sharedIndiDriverTypes(deviceType);
  const others = await Promise.allSettled(
    otherTypes.map((type) => apiPinsService.getINDIDeviceList(type))
  );
  const listsByType = {};
  otherTypes.forEach((type, index) => {
    const response = others[index].status === 'fulfilled' ? others[index].value : null;
    listsByType[type] = Array.isArray(response?.Response) ? response.Response : [];
  });
  return addSharedIndiDrivers(deviceType, own, listsByType);
}

/**
 * The drivers that can be used right away, for the driver finders. PINS starts a driver by its
 * name, whatever type it is filed under.
 *
 * @param {string[]} listTypes the lists an older plugin may file the drivers in
 * @returns {Promise<{ drivers: Array, isCatalogue: boolean }>} throws when a list is missing
 */
export async function fetchInstalledIndiDrivers(listTypes) {
  const [first, ...rest] = listTypes;
  const drivers = await readDriverList(first);
  if (isIndiCatalogue(drivers)) {
    return { drivers: drivers.filter((driver) => driver.Installed), isCatalogue: true };
  }
  const others = await Promise.all(rest.map(readDriverList));
  return { drivers: [drivers, ...others].flat(), isCatalogue: false };
}

/** Whether PINS finds its drivers itself, so an install needs neither type nor label. */
export async function hasIndiCatalogue() {
  try {
    return isIndiCatalogue(await readDriverList('telescope'));
  } catch {
    return false;
  }
}
