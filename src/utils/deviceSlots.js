// The equipment slots under the names the different parts of the app and NINA use for them:
//   apiAction     key of DEVICE_MAP and method of apiService
//   apiName       entry of store.existingEquipmentList
//   path          /v2/api/equipment/<path>/...
//   event         prefix of the event history's <event>-CONNECTED / <event>-DISCONNECTED
//   connectedKey  store field with the state from the event history
//   infoKey       store field with the device state NINA reports
//   nameKey       components.connectEquipment.<nameKey>.name
// No imports, so stores and services can use it without an import cycle.
export const DEVICE_SLOTS = [
  {
    apiAction: 'cameraAction',
    apiName: 'camera',
    path: 'camera',
    event: 'CAMERA',
    connectedKey: 'isCameraConnected',
    infoKey: 'cameraInfo',
    nameKey: 'camera',
  },
  {
    apiAction: 'guideCameraAction',
    apiName: 'guidecamera',
    path: 'guidecamera',
    event: 'GUIDECAMERA',
    connectedKey: 'isGuideCameraConnected',
    infoKey: 'guideCameraInfo',
    nameKey: 'guideCamera',
  },
  {
    apiAction: 'mountAction',
    apiName: 'mount',
    path: 'mount',
    event: 'MOUNT',
    connectedKey: 'isMountConnected',
    infoKey: 'mountInfo',
    nameKey: 'mount',
  },
  {
    apiAction: 'focusAction',
    apiName: 'focuser',
    path: 'focuser',
    event: 'FOCUSER',
    connectedKey: 'isFocuserConnected',
    infoKey: 'focuserInfo',
    nameKey: 'focuser',
  },
  {
    apiAction: 'filterAction',
    apiName: 'filter',
    path: 'filterwheel',
    event: 'FILTERWHEEL',
    connectedKey: 'isFilterConnected',
    infoKey: 'filterInfo',
    nameKey: 'filter',
  },
  {
    apiAction: 'rotatorAction',
    apiName: 'rotator',
    path: 'rotator',
    event: 'ROTATOR',
    connectedKey: 'isRotatorConnected',
    infoKey: 'rotatorInfo',
    nameKey: 'rotator',
  },
  {
    apiAction: 'guiderAction',
    apiName: 'guider',
    path: 'guider',
    event: 'GUIDER',
    connectedKey: 'isGuiderConnected',
    infoKey: 'guiderInfo',
    nameKey: 'guider',
  },
  {
    apiAction: 'safetyAction',
    apiName: 'safety',
    path: 'safetymonitor',
    event: 'SAFETY',
    connectedKey: 'isSafetyConnected',
    infoKey: 'safetyInfo',
    nameKey: 'safety',
  },
  {
    apiAction: 'flatdeviceAction',
    apiName: 'flatdevice',
    path: 'flatdevice',
    event: 'FLAT',
    connectedKey: 'isFlatdeviceConnected',
    infoKey: 'flatdeviceInfo',
    nameKey: 'flat',
  },
  {
    apiAction: 'domeAction',
    apiName: 'dome',
    path: 'dome',
    event: 'DOME',
    connectedKey: 'isDomeConnected',
    infoKey: 'domeInfo',
    nameKey: 'dome',
  },
  {
    apiAction: 'weatherAction',
    apiName: 'weather',
    path: 'weather',
    event: 'WEATHER',
    connectedKey: 'isWeatherConnected',
    infoKey: 'weatherInfo',
    nameKey: 'weather',
  },
  {
    apiAction: 'switchAction',
    apiName: 'switch',
    path: 'switch',
    event: 'SWITCH',
    connectedKey: 'isSwitchConnected',
    infoKey: 'switchInfo',
    nameKey: 'switch',
  },
];

const BY_ACTION = new Map(DEVICE_SLOTS.map((slot) => [slot.apiAction, slot]));
const BY_API_NAME = new Map(DEVICE_SLOTS.map((slot) => [slot.apiName, slot]));
const BY_PATH = new Map(DEVICE_SLOTS.map((slot) => [slot.path, slot]));

export const slotForAction = (apiAction) => BY_ACTION.get(apiAction) ?? null;
export const slotForApiName = (apiName) => BY_API_NAME.get(apiName) ?? null;
export const slotForPath = (path) => BY_PATH.get(path) ?? null;

/** Locale key of the device type's name ("Mount", "Camera", ...), '' for an unknown one. */
export function slotNameKey(apiAction) {
  const slot = slotForAction(apiAction);
  return slot ? `components.connectEquipment.${slot.nameKey}.name` : '';
}
