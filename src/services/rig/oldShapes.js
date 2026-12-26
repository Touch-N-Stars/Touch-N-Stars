// Turns what the v3 contract (docs/rebuild/CONTRACT.md, "Dialogs, messages and progress" and "Running
// work") delivers into the shapes the stores and components know from the hubs and the polling.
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

/**
 * The runtime values of one step of a sequence, with the time left as text again.
 * @param {number|null} now by the clock of the rig; null = not known yet, the time is left out
 */
export function toSequenceValues({ remainingUntil, ...values }, now) {
  if (!remainingUntil || now === null) return values;
  const hours = Math.max(0, Date.parse(remainingUntil) - now) / 3600000;
  return { ...values, RemainingTime: toHms(hours) };
}

// What NINA logs for it. The log is where the plugin's autofocus info has its text from.
const AUTOFOCUS_CANCELED = 'AutoFocus cancelled';

/** The answer of the plugin's autofocus info. It counts a cancellation as an error, too. */
export function toAutofocusInfo({ running, lastRun }) {
  const result = running ? undefined : lastRun?.result;
  return {
    Success: true,
    autofocus_running: running,
    newAfGraph: result === 'succeeded',
    afError: result === 'failed' || result === 'canceled',
    afErrorText: result === 'canceled' ? AUTOFOCUS_CANCELED : ((result && lastRun.message) ?? ''),
  };
}

/**
 * Newest first, like the points of the event history. The contract sorts them by position, and N.I.N.A. measures on at
 * either end, always outside of the points before: what is new since the last look is the newest, otherwise the end the
 * focuser stands at.
 */
function newestFirst(points, known, focuserPosition) {
  // A second attempt begins with new points
  const isSameAttempt = known.every(({ Position }) =>
    points.some((point) => point.Position === Position)
  );
  const age = new Map(isSameAttempt ? known.map(({ Position }, index) => [Position, index]) : []);
  const distance = ({ Position }) =>
    Number.isFinite(focuserPosition) ? Math.abs(Position - focuserPosition) : 0;
  return [...points].sort(
    (a, b) => (age.get(a.Position) ?? -1) - (age.get(b.Position) ?? -1) || distance(a) - distance(b)
  );
}

/**
 * What autofocusStore.js otherwise collects from the event history.
 * @param {{ lastStartTime: string|null, points: object[] }} [before]  the run as it was written last
 * @param {number} [focuserPosition]
 */
export function toAutofocusRun({ running, run, lastRun }, before, focuserPosition) {
  // Without a start it was over before the plugin was there, and the event history has none either.
  const shown = run ?? (lastRun?.startedAt ? lastRun : null);
  const lastStartTime = shown?.startedAt ?? null;
  const points = (shown?.points ?? []).map(({ position, value }) => ({
    Position: position,
    HFR: value,
  }));
  const known = before?.lastStartTime === lastStartTime ? before.points : [];
  return {
    isRunning: running,
    isFinished: !running && lastRun?.result === 'succeeded',
    lastStartTime,
    lastFinishTime: running ? null : (shown?.endedAt ?? null),
    points: newestFirst(points, known, focuserPosition),
  };
}

/**
 * What a plate solve found, as the ninaAPI has it.
 * @param {{ state: string, result?: object }} solve
 */
export function toPlateSolveResult({ state, result }) {
  if (state !== 'succeeded') return { Success: false };
  const { rightAscension, declination, positionAngle, pixelScale, radius, flipped } = result;
  const hours = rightAscension / DEGREES_PER_HOUR;
  return {
    Success: true,
    Coordinates: {
      RA: hours,
      RADegrees: rightAscension,
      RAString: toHms(hours),
      Dec: declination,
      DecString: toDms(declination),
      Epoch: 'J2000',
    },
    PositionAngle: positionAngle,
    Orientation: positionAngle,
    Pixscale: pixelScale,
    Radius: radius,
    Flipped: flipped,
  };
}

/**
 * A saved image as the ninaAPI lists it, which has these values where v3 leaves something out.
 * `fromV3` says that its `Id` is that of the contract.
 */
export function toHistoryEntry({ FocuserPosition, FocuserTemperature, ...image }, isPINS, session) {
  return {
    Id: `${session}-${image.number}`,
    CameraName: '',
    TelescopeName: '',
    Filter: '',
    TargetName: '',
    ExposureTime: 'NaN',
    Temperature: 'NaN',
    Gain: -1,
    Offset: -1,
    Stars: -1,
    HFR: 'NaN',
    HFRStDev: 'NaN',
    ...image,
    // Only the ninaAPI of PINS has them.
    ...(isPINS && {
      FocuserPosition: FocuserPosition ?? null,
      FocuserTemperature: FocuserTemperature ?? null,
      IsDeleted: false,
    }),
    fromV3: true,
  };
}
