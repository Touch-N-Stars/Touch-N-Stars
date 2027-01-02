// Which connection settings belong to a picked device (DeviceConnectionSettings.vue). `device` is
// the entry of the device list ({ Id, DisplayName, Category }). No Vue, no stores.

// NINA's manual and networked wheels have no slots of their own: their filters are the
// profile's filter list, so a slot count changes nothing for them.
export const SLOTLESS_WHEEL_IDS = ['Manual Filter Wheel', 'Networked Filter Wheel'];
const WEATHER_API_KEY_DEVICES = ['OpenWeatherMap', 'TheWeatherCompany', 'Weather Underground'];
// Settings of pins' native OnStepX driver live in Touch'N'Stars itself
export const ONSTEPX_ID = 'OnStepX';

/** The names the settings components have for the slots; no `serial`: never set up over INDI here. */
export const PANEL_TYPES = {
  cameraAction: { alpaca: 'camera' },
  guideCameraAction: { alpaca: 'guidecamera' },
  mountAction: { alpaca: 'telescope', serial: 'mount' },
  focusAction: { alpaca: 'focuser', serial: 'focuser' },
  filterAction: { alpaca: 'filterwheel', serial: 'filterwheel' },
  rotatorAction: { alpaca: 'rotator', serial: 'rotator' },
  flatdeviceAction: { alpaca: 'flatdevice', serial: 'flatdevice' },
  domeAction: { alpaca: 'dome', serial: 'dome' },
  safetyAction: { alpaca: 'safetymonitor', serial: 'safety' },
  switchAction: { alpaca: 'switch', serial: 'switch' },
  weatherAction: { alpaca: 'weather', serial: 'weather' },
};

export const isAlpacaDirect = (device) => device?.Category === 'ASCOM Alpaca';

export const needsWeatherApiKey = (device) => WEATHER_API_KEY_DEVICES.includes(device?.DisplayName);

export const isSvbonyPowerbox = (...names) =>
  names
    .filter(Boolean)
    .map((name) => String(name).toLowerCase())
    .some((name) => name.includes('svbony') && name.includes('powerbox'));

/** Nothing picked, or the "no device" entry of the list. */
export const isNoDevice = (device) => !device || ['No_Device', 'No_Guider'].includes(device.Id);

/** @returns {Array<'guider'|'onstepx'|'weatherKey'|'slots'|'alpaca'|'serial'|'powerbox'>} */
export function connectionPanels(apiAction, device) {
  if (isNoDevice(device)) return [];
  if (apiAction === 'guiderAction') return ['guider'];
  if (apiAction === 'mountAction' && device.Id === ONSTEPX_ID) return ['onstepx'];
  if (apiAction === 'weatherAction' && needsWeatherApiKey(device)) return ['weatherKey'];

  const types = PANEL_TYPES[apiAction] ?? {};
  const alpaca = isAlpacaDirect(device);
  const indi = String(device.DisplayName ?? '')
    .toLowerCase()
    .includes('indi');
  const panels = [];
  if (apiAction === 'filterAction' && !alpaca && !indi && !SLOTLESS_WHEEL_IDS.includes(device.Id)) {
    panels.push('slots');
  }
  if (alpaca) panels.push('alpaca');
  else if (indi && types.serial) panels.push('serial');
  if (
    apiAction === 'switchAction' &&
    isSvbonyPowerbox(device.DisplayName, device.Name, device.Id)
  ) {
    panels.push('powerbox');
  }
  return panels;
}
