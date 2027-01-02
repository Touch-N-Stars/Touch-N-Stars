// The devices with a page of their own, in the order of the light path, and what of them the app
// shows in a sheet. The ids are those of the navigation entries (navItems.js), the names those of
// the equipment slots (deviceSlots.js). No Vue, no stores.
import { slotForApiName } from '@/utils/deviceSlots';
import { CORE_NAV_ITEMS } from '@/utils/navItems';

const API_NAMES = {
  camera: 'camera',
  mount: 'mount',
  autofocus: 'focuser',
  guider: 'guider',
  filter: 'filter',
  rotator: 'rotator',
  flat: 'flatdevice',
  switch: 'switch',
  dome: 'dome',
};
// Steered rarely and with more than fits a sheet
const PAGE_ONLY = ['dome'];

export const DEVICES = Object.entries(API_NAMES).map(([id, apiName]) => {
  const { infoKey, nameKey } = slotForApiName(apiName);
  return {
    id,
    apiName,
    infoKey,
    labelKey: `components.connectEquipment.${nameKey}.name`,
    to: CORE_NAV_ITEMS.find((item) => item.id === id).to,
    hasSheet: !PAGE_ONLY.includes(id),
  };
});

export const deviceById = (id) => DEVICES.find((device) => device.id === id) ?? null;
