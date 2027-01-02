// What the user reads for an error code of the v3 contract. The `message` of an error is for logs;
// it is shown only for a code without a text, where it is what the driver or NINA said.
import i18n from '@/i18n';
import { slotForPath, slotNameKey } from '@/utils/deviceSlots';

// The last part of the code: most of them exist for every device.
const TEXTS = new Set([
  'alreadyConnected',
  'busy',
  'cannotMove',
  'folderNotFound',
  'holdTimeout',
  'mountNotConnected',
  'mountNotParked',
  'moveFailed',
  'noDeviceChosen',
  'noSuchDevice',
  'noSuchFilter',
  'noSuchSwitch',
  'notAvailable',
  'notConnected',
  'notReached',
  'notResponding',
  'notSupported',
  'notSynced',
  'parked',
  'safetyMonitorNotConnected',
  'shutterClosing',
  'shutterNotOpen',
  'slewing',
  'stopFailed',
  'stopNotConfirmed',
  'stopNotSent',
  'timeout',
  'unsafe',
]);

// What means something else where no device is involved: components.rigErrors.<area>.<name>
const AREA_TEXTS = {
  storage: new Set([
    'busy',
    'inUse',
    'noImageFolder',
    'notEnoughSpace',
    'notFound',
    'notReady',
    'readOnly',
    'timeout',
  ]),
  files: new Set(['busy', 'intoItself', 'notEnoughSpace', 'notFound', 'readOnly', 'timeout']),
};

/** @param {{ code?: string, message?: string }} [error] */
export function rigErrorText({ code, message = '' } = {}) {
  const [topic, name] = code?.split('.') ?? [];
  const { t } = i18n.global;
  if (AREA_TEXTS[topic]?.has(name)) return t(`components.rigErrors.${topic}.${name}`);
  if (!TEXTS.has(name)) return message;
  const slot = slotForPath(topic);
  const device = slot ? t(slotNameKey(slot.apiAction)) : topic;
  return t(`components.rigErrors.${name}`, { device });
}
