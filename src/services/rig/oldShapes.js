// Turns the lists of the v3 contract (docs/rebuild/CONTRACT.md, "Dialogs, messages and progress")
// into the shapes the stores and components know from the hubs of PINS and the polling of NINA.
// Where the two show the same thing differently today, both stay as they are: `isPINS` is only
// about that.
import i18n from '@/i18n';

export const DIALOG_TYPES = {
  plateSolving: 'NINA.WPF.Base.ViewModel.PlateSolvingStatusVM',
  meridianFlip: 'NINA.WPF.Base.ViewModel.MeridianFlipVM',
  manualRotator: 'NINA.Equipment.Equipment.MyRotator.ManualRotator',
  autofocus: 'NINA.WPF.Base.ViewModel.AutoFocus.AutoFocusVM',
  hocusFocus: 'NINA.Joko.Plugins.HocusFocus.AutoFocus.HocusFocusVM',
  tppa: 'NINA.Plugins.PolarAlignment.TPAPAVM',
  messageBox: 'NINA.Core.MyMessageBox.MyMessageBox',
};

const UNKNOWN = '--';
const ARCSECONDS_PER_DEGREE = 3600;
const DEGREES_PER_HOUR = 15;

// NaN and infinity come as text.
const isKnown = Number.isFinite;
const toFixed = (value) => (isKnown(value) ? value.toFixed(2) : UNKNOWN);

const twoDigits = (number) => String(number).padStart(2, '0');

/** Sign, degrees or hours, minutes and seconds */
function sexagesimal(value) {
  const seconds = Math.round(Math.abs(value) * 3600);
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return [value < 0 ? '-' : '', ...parts.map(twoDigits)];
}
function toHms(hours) {
  const [sign, h, m, s] = sexagesimal(hours);
  return `${sign}${h}:${m}:${s}`;
}
function toDms(degrees) {
  const [sign, d, m, s] = sexagesimal(degrees);
  return `${sign}${d}° ${m}' ${s}"`;
}

function toErrorDistance({ raError, decError, distance, bearing }, isPINS) {
  const needed = isPINS ? [raError, decError, distance, bearing] : [raError];
  if (!needed.every(isKnown)) return UNKNOWN;
  const ra = toHms(raError / ARCSECONDS_PER_DEGREE / DEGREES_PER_HOUR);
  if (!isPINS) return ra;
  const dms = (arcseconds) => toDms(arcseconds / ARCSECONDS_PER_DEGREE);
  return `RA: ${ra}; Dec: ${dms(decError)}; Distance: ${dms(distance)}; Bearing: ${toDms(bearing)}`;
}

function toMeasurement(solve, isPINS) {
  const time = new Date(solve.time);
  return {
    time: [time.getHours(), time.getMinutes(), time.getSeconds()].map(twoDigits).join(':'),
    success: solve.success,
    errorDistance: toErrorDistance(solve, isPINS),
    rotation: isKnown(solve.rotation) ? solve.rotation.toFixed(2) : null,
  };
}

function toSlewAndCenter({ text, plateSolving }, isPINS) {
  const measurements = (plateSolving?.solves ?? []).map((solve) => toMeasurement(solve, isPINS));
  return {
    active: true,
    status: text ?? '',
    currentMeasurement: measurements.at(-1) ?? null,
    measurements,
  };
}

/** The raw values on PINS, the ready-made texts of NINA's window on NINA, see manualRotatorContent.js. */
function toRotatorContent({ position, targetPosition, rotation, direction }, isPINS) {
  if (isPINS) {
    return {
      Position: position,
      AbsTargetPosition: targetPosition,
      Rotation: rotation,
      Direction: direction,
    };
  }
  const { t } = i18n.global;
  return {
    Text1: t('dialogs.manualRotator.currentPosition'),
    Text2: toFixed(position),
    Text3: '°',
    Text4: t('dialogs.manualRotator.targetPosition'),
    Text5: toFixed(targetPosition),
    Text6: '°',
    Text7: toFixed(rotation),
    Text8: '°',
    Text9: direction,
  };
}

/** A dialog as DialogModal.vue reads it. `v3` is what the contract delivered, with the ids. */
export function toDialog(dialog, isPINS) {
  const { type, title, text, meridianFlip, manualRotator } = dialog;
  const shown = { ContentType: type, Title: title, Content: { Message: text }, v3: dialog };
  if (type === DIALOG_TYPES.plateSolving) {
    shown.slewAndCenter = toSlewAndCenter(dialog, isPINS);
  } else if (meridianFlip) {
    shown.meridianFlip = { steps: meridianFlip.steps };
    // The dialog has never shown the countdown on PINS: it looks for it under another name.
    if (!isPINS) shown.Content = { RemainingTime: toHms(meridianFlip.remainingSeconds / 3600) };
  } else if (manualRotator) {
    shown.Content = toRotatorContent(manualRotator, isPINS);
  }
  return shown;
}

/** A message box as MessageBoxModal.vue reads it. */
export const toMessageBox = (dialog) => ({
  id: dialog.id,
  title: dialog.title,
  text: dialog.text,
  v3: dialog,
});

// The position is the number the notification hub uses.
const MESSAGE_TYPES = ['information', 'success', 'warning', 'error'];

export const toNotification = ({ type, title, text, displaySeconds }) => ({
  type: MESSAGE_TYPES.indexOf(type),
  title,
  message: text,
  lifetimeMs: displaySeconds * 1000,
});

/** An entry as infoProgress.vue reads it; a line without `value` gets no bar there. */
export function toProgress({ source, time, lines }) {
  const entry = { source, timestamp: new Date(time), fromV3: true };
  for (const { slot, text, value, max } of lines) {
    const suffix = slot === 1 ? '' : slot;
    entry[`status${suffix}`] = text;
    entry[`progress${suffix}`] = value;
    entry[`maxProgress${suffix}`] = max;
  }
  return entry;
}
