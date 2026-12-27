// The decisions behind the dome page. No Vue, no stores.

const SHUTTER_STATES = {
  ShutterOpen: 'open',
  ShutterClosed: 'closed',
  ShutterOpening: 'opening',
  ShutterClosing: 'closing',
  ShutterError: 'error',
};

/** 'open', 'closed', 'opening', 'closing', 'error', or 'unknown' when the dome reports none. */
export const shutterState = (dome) => SHUTTER_STATES[dome?.ShutterStatus] ?? 'unknown';

/**
 * What can be asked of the shutter: both ways when it is not known where it stands, and while it
 * moves the way it is going.
 */
export function shutterActions(dome) {
  if (!dome?.CanSetShutter) return [];
  const state = shutterState(dome);
  if (state === 'open' || state === 'closing') return ['close'];
  if (state === 'closed' || state === 'opening') return ['open'];
  return ['close', 'open'];
}

/** Without its radius N.I.N.A. cannot tell where the opening has to be. The default is 0. */
export const lacksDomeRadius = (domeSettings) => domeSettings?.DomeRadius_mm <= 0;

/** Why the following cannot be switched on: 'shutter', 'mount', 'radius', or null. */
export function followBlocker(dome, mount, domeSettings) {
  if (shutterState(dome) !== 'open') return 'shutter';
  if (!mount?.Connected) return 'mount';
  return lacksDomeRadius(domeSettings) ? 'radius' : null;
}

/**
 * True when the roof could hit the telescope: the mount is not known to be parked, and the profile
 * neither parks it before the shutter moves nor refuses to move the shutter then.
 */
export function closingNeedsQuestion(mount, domeSettings) {
  if (mount?.Connected && mount.AtPark) return false;
  return !(domeSettings?.ParkMountBeforeShutterMove || domeSettings?.RefuseUnsafeShutterMove);
}

/** The azimuth as a number, or null: a dome that does not know it reports "NaN". */
export const domeAzimuth = (dome) => (Number.isFinite(dome?.Azimuth) ? dome.Azimuth : null);

/** Distance of two azimuths over the shorter way. */
function azimuthDistance(a, b) {
  const distance = Math.abs(a - b) % 360;
  return Math.min(distance, 360 - distance);
}

const HAS_STARTED = {
  open: (dome) => ['open', 'opening'].includes(shutterState(dome)),
  close: (dome) => ['closed', 'closing'].includes(shutterState(dome)),
  home: (dome) => Boolean(dome.AtHome || dome.Slewing),
  park: (dome) => Boolean(dome.AtPark || dome.Slewing),
  slew: (dome, azimuth) =>
    Boolean(dome.Slewing) ||
    (domeAzimuth(dome) !== null && azimuthDistance(dome.Azimuth, azimuth) <= 1),
};

/** Whether the dome shows that it follows a command: it moves, or is where it should go. */
export const hasStarted = (action, dome, azimuth) => HAS_STARTED[action](dome ?? {}, azimuth);
