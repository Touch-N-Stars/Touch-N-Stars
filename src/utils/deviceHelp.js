// What to suggest for a device that does not connect or dropped out (see deviceProblemStore).
// Pure, so every combination of device and backend can be tested. It only picks among the helpers
// that exist already: the USB overview, the driver finders and the device settings.
import { DEVICE_BRANDS } from '@/utils/deviceDriverCatalog';
import { isNativeOnStepX, isSimulatorDriver } from '@/utils/serialPorts';
import { NATIVE_GUIDER_ID } from '@/utils/nativeGuider';

const ALPACA_CATEGORY = 'ASCOM Alpaca';

/**
 * What kind of device it is, as far as the help differs:
 *   'nativeGuider' | 'guiderSoftware'  guiders are software, no cable of their own
 *   'simulator'                        needs neither cable nor driver
 *   'alpaca'                           reached over the network
 *   'indi'                             run by an INDI driver (PINS)
 *   'onstepx'                          PINS' own serial driver for OnStepX mounts
 *   'native'                           any other driver PINS brings itself
 *   'windows'                          N.I.N.A. on Windows: drivers and ports are set up there
 *   'unknown'                          PINS, but the device list has not told yet
 */
export function deviceKind({ apiAction, device, settings, isPINS }) {
  const { id = '', name = '', category = '' } = device ?? {};
  if (apiAction === 'guiderAction') {
    return id === NATIVE_GUIDER_ID ? 'nativeGuider' : 'guiderSoftware';
  }
  const isIndi = category === 'INDI' || /\(INDI\)/.test(name);
  if (/simulator/i.test(name) || (isIndi && isSimulatorDriver(settings?.IndiDriver))) {
    return 'simulator';
  }
  if (category === ALPACA_CATEGORY) return 'alpaca';
  if (!isPINS) return 'windows';
  if (isNativeOnStepX(apiAction, settings)) return 'onstepx';
  if (isIndi) return 'indi';
  return category && category !== 'OFFLINE' ? 'native' : 'unknown';
}

/** Whether the app can find the driver for this device type from its brand (PINS only). */
export function hasDriverFinder(apiAction, indiType) {
  return apiAction === 'mountAction' || Boolean(DEVICE_BRANDS[indiType]);
}

function stepKey(kind, problem, { ports, driver }) {
  if (problem.kind === 'noAnswer') return 'noAnswer';
  if (kind === 'nativeGuider' || kind === 'guiderSoftware' || kind === 'simulator') return kind;
  const network = kind === 'alpaca';
  if (problem.kind === 'lost') return network ? 'lostNetwork' : 'lost';
  if (problem.workedBefore) return network ? 'workedBeforeNetwork' : 'workedBefore';
  if (network) return 'network';
  if (kind === 'windows') return 'windows';
  if (ports) return 'firstPort';
  return driver ? 'firstDriver' : 'first';
}

/**
 * The help for one problem.
 *
 * @param {object} context
 * @param {string} context.apiAction
 * @param {object} context.problem       entry of deviceProblemStore.problems
 * @param {object} [context.settings]    the device's section of the profile
 * @param {boolean} context.isPINS
 * @param {boolean} context.serialPossible  see useSerialPortCheck()
 * @param {boolean} context.finder       a driver finder exists and may be offered here
 * @param {boolean} context.configurable the device has settings to open
 * @param {boolean} context.capturing    a sequence or an exposure is running
 * @returns {{ kind: string, step: string, main: string[], more: string[], driverPaused: boolean }}
 *   `step` is the next step to suggest, `main` and `more` hold 'retry' | 'ports' | 'driver' |
 *   'settings', `driverPaused` that the driver finder is held back because of the capture
 */
export function deviceHelp({
  apiAction,
  problem,
  settings,
  isPINS,
  serialPossible,
  finder,
  configurable,
  capturing,
}) {
  const kind = deviceKind({ apiAction, device: problem.device, settings, isPINS });
  // Retrying, the port overview or another driver cannot help: only the connection mode can.
  if (problem.kind === 'onstepPort') {
    return {
      kind,
      step: 'onstepPort',
      main: configurable ? ['settings'] : [],
      more: [],
      driverPaused: false,
    };
  }
  // Without an answer nothing is known about the device, so nothing is suggested to change.
  const answered = problem.kind !== 'noAnswer';
  const ports =
    answered &&
    serialPossible &&
    problem.serial !== false &&
    (kind === 'indi' || kind === 'onstepx');
  const driverFits =
    answered && isPINS && finder && ['indi', 'onstepx', 'native', 'unknown'].includes(kind);
  const driver = driverFits && !capturing;

  // Once a device has worked its driver fits: look at power and cable first. The finder stands in
  // front only where a wrong driver is a likely reason - the first connect of an INDI device.
  const driverFirst = driver && kind === 'indi' && !problem.workedBefore;

  const main = ['retry'];
  if (ports) main.push('ports');
  if (driverFirst) main.push('driver');
  const more = [];
  if (driver && !driverFirst) more.push('driver');
  if (configurable) more.push('settings');

  return {
    kind,
    step: stepKey(kind, problem, { ports, driver: driverFirst }),
    main,
    more,
    driverPaused: driverFits && capturing,
  };
}
