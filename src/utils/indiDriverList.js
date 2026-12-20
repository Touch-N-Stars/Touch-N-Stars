// src/utils/indiDriverList.js
//
// Loading the INDI driver list a driver dropdown offers for one device type. The pure parts
// (which drivers serve several types) live in indiSetup.js.
import apiPinsService from '@/services/apiPinsService';
import { addSharedIndiDrivers, sharedIndiDriverTypes } from '@/utils/indiSetup';

/**
 * The PINS driver list of the device type, plus the drivers PINS files under another type that
 * serve this one too (the UPB's focuser, OnStep's focuser and rotator, ...).
 *
 * Throws when the device type's own list cannot be read. A missing other list only costs its
 * shared drivers.
 */
export async function fetchIndiDriverList(deviceType) {
  const otherTypes = sharedIndiDriverTypes(deviceType);
  const [own, ...others] = await Promise.allSettled(
    [deviceType, ...otherTypes].map((type) => apiPinsService.getINDIDeviceList(type))
  );
  if (own.status === 'rejected') throw own.reason;
  if (!Array.isArray(own.value?.Response)) {
    throw new Error(own.value?.Error || 'no driver list');
  }
  const listsByType = {};
  otherTypes.forEach((type, index) => {
    const response = others[index].status === 'fulfilled' ? others[index].value : null;
    listsByType[type] = Array.isArray(response?.Response) ? response.Response : [];
  });
  return addSharedIndiDrivers(deviceType, own.value.Response, listsByType);
}
