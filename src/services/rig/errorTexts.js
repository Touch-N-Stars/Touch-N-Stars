// What the user reads for an error code of the v3 contract. The `message` of an error is for logs;
// it is shown only for a code without a text, where it is what the driver or NINA said.
import i18n from '@/i18n';
import { slotForPath, slotNameKey } from '@/utils/deviceSlots';

// The last part of the code: most of them exist for every device.
const TEXTS = new Set([
  'alreadyConnected',
  'busy',
  'cannotMove',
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

/** @param {{ code?: string, message?: string }} [error] */
export function rigErrorText({ code, message = '' } = {}) {
  const [topic, name] = code?.split('.') ?? [];
  if (!TEXTS.has(name)) return message;
  const { t } = i18n.global;
  const slot = slotForPath(topic);
  const device = slot ? t(slotNameKey(slot.apiAction)) : topic;
  return t(`components.rigErrors.${name}`, { device });
}
