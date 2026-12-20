// Helpers for the list from apiService.availableSerialPorts().

// That list also carries the /dev/serial/by-id and /dev/serial/by-path links, which name the
// same devices a second and third time. A beginner should see every device once.
export function physicalSerialPorts(list) {
  return (list || []).filter(
    (entry) => !entry.separator && entry.Port && !entry.Port.startsWith('/dev/serial/')
  );
}

// The port that can be taken without asking: no port chosen yet and exactly one device
// plugged in. Otherwise null.
export function autoSerialPort(ports, currentPort) {
  if (currentPort) return null;
  return ports.length === 1 ? ports[0].Port : null;
}

export function serialPortLabel(entry) {
  return entry.Description ? `${entry.Port} – ${entry.Description}` : entry.Port;
}

// ---------------------------------------------------------------------------------------------
// Serial port overview: which port is there, which device is set to it, is it connected.
// Everything below is pure so it can be tested without a backend.
// ---------------------------------------------------------------------------------------------

export const SERIAL_MODE = 'CONNECTION_SERIAL';
const NO_DEVICE_ID = 'No_Device';

// Kernel names that are handed out in plug-in order: after a replug or a reboot the same
// adapter can come back under another number.
const NUMBERED_PORT = /^\/dev\/tty(USB|ACM)\d+$/;

export function isNumberedPortName(path) {
  return NUMBERED_PORT.test(path || '');
}

// pins drives OnStepX mounts itself, without INDI. That driver reads TelescopeSettings.SerialPort
// and never the Indi* fields, which keep their defaults (or an old INDI setup) and would put
// the mount on the wrong port.
export const NATIVE_ONSTEPX_ID = 'OnStepX';

export function isNativeOnStepX(apiAction, settings) {
  return apiAction === 'mountAction' && settings?.Id === NATIVE_ONSTEPX_ID;
}

// INDI drivers that talk to an OnStep controller (see SHARED_INDI_DRIVERS in indiSetup.js).
const ONSTEP_INDI_DRIVERS = ['indi_lx200_OnStep', 'indi_lx200_proxisky'];

/**
 * Whether an INDI device of this slot would connect over a serial port while the mount runs on
 * pins' own OnStepX driver, which holds the OnStep's USB port. Only then does it matter which
 * driver serves the device (sharesNativeOnStepXPort).
 *
 * @param {string} apiAction the device to connect
 * @param {object} settings its section of the profile
 * @param {object} mountSettings TelescopeSettings of the profile
 */
export function isSerialBesideNativeOnStepX(apiAction, settings, mountSettings) {
  if (apiAction === 'mountAction' || !isNativeOnStepX('mountAction', mountSettings)) return false;
  return (settings?.IndiConnectionMode || SERIAL_MODE) === SERIAL_MODE;
}

/**
 * Whether connecting this INDI device would open the OnStep's USB port a second time: the INDI
 * OnStep driver serves the focuser, rotator or weather over a serial connection beside the
 * native OnStepX mount. Over the network (OnStep's WiFi or Ethernet) both work side by side.
 *
 * `driver` is the driver that runs the device. The device list cannot tell (its DriverInfo just
 * says "INDI Driver"), and the slot's own IndiDriver is no proof either way: a slot set to "None"
 * still lists the OnStep device another slot's driver brought up. The live INDI snapshot names
 * it (DriverExec); the slot's IndiDriver is only the fallback while the driver is not running.
 */
export function sharesNativeOnStepXPort(apiAction, settings, mountSettings, driver) {
  return (
    isSerialBesideNativeOnStepX(apiAction, settings, mountSettings) &&
    ONSTEP_INDI_DRIVERS.includes(driver || settings?.IndiDriver)
  );
}

// Simulators need no cable. Their driver still publishes a serial port, so without this the
// telescope simulator of a test profile would show up as a mount searching for its port.
export function isSimulatorDriver(driver) {
  return /simulator/i.test(driver || '');
}

// INDI drivers that reach their hardware through the maker's USB library. They have no serial
// port to check, but every PINS profile section carries one with a default value.
const DIRECT_USB_DRIVER =
  /^indi_(asi|toupcam|altaircam|bressercam|mallincam|nncam|ogmacam|omegonprocam|starshootg|tscam|svbony|playerone|fli|sx|oasis)_|^indi_mi_.*_usb/;

/**
 * Whether the profile lets this device use a serial port at all. The running driver knows better
 * (liveSerialState), but before the first connect there is none to ask.
 */
export function canUseSerialPort(apiAction, settings) {
  if (isNativeOnStepX(apiAction, settings)) return true;
  const driver = settings?.IndiDriver;
  if (!driver || driver === 'None' || isSimulatorDriver(driver)) return false;
  if (DIRECT_USB_DRIVER.test(driver)) return false;
  return (settings.IndiConnectionMode || SERIAL_MODE) === SERIAL_MODE;
}

const byPortName = (a, b) => a.port.localeCompare(b.port, undefined, { numeric: true });

// USB-serial chips that answer with their maker's default strings instead of a device name.
// The backend sends no vendor id, but udev puts it into the by-id name when the chip has no
// manufacturer string (CH340: usb-1a86_USB_Serial-if00-port0), and otherwise the maker's name.
// A device that names itself (Pegasus Astro, ZWO) matches none of these and keeps its name.
const SERIAL_CHIPS = [
  { chip: 'ch34x', vendorIds: ['1a86'], maker: /^(qinheng|wch\b|wch\.cn)/i },
  { chip: 'ftdi', vendorIds: ['0403'], maker: /^ftdi\b/i },
  { chip: 'prolific', vendorIds: ['067b'], maker: /^prolific\b/i },
  { chip: 'cp210x', vendorIds: ['10c4'], maker: /^silicon lab/i },
  { chip: 'arduino', vendorIds: ['2341', '2a03'], maker: /^arduino\b/i },
  { chip: 'esp32', vendorIds: ['303a'], maker: /^espressif\b/i },
];

/**
 * The generic chip behind a port, or '' when the adapter names itself or nothing is known.
 * Such a chip sits in many different devices, so it tells the kind of hardware, not the device.
 *
 * @param {{ description?: string, byId?: string[] }} entry  a port from serialPortIndex()
 */
export function serialAdapterChip(entry) {
  // The backend joins the sysfs strings as "manufacturer - product".
  const description = entry?.description || '';
  const maker = description.includes(' - ') ? description.split(' - ')[0] : '';
  const ids = (entry?.byId || []).map((path) =>
    path
      .split('/')
      .pop()
      .replace(/^usb-/, '')
      .replace(/-if\d+.*$/, '')
      .replace(/_/g, ' ')
  );
  const vendorIds = ids
    .map((id) => id.split(' ')[0].toLowerCase())
    .filter((token) => /^[0-9a-f]{4}$/.test(token));

  const match = SERIAL_CHIPS.find(
    (known) =>
      known.maker.test(maker) ||
      ids.some((id) => known.maker.test(id)) ||
      vendorIds.some((vendorId) => known.vendorIds.includes(vendorId))
  );
  return match ? match.chip : '';
}

/**
 * Turns the answer of GET /api/indi/serialports ({ Ports, ByIdLinks, ByPathLinks }) into one
 * entry per physical port with its udev links attached, plus a link -> port lookup.
 * A link whose target is missing from Ports still gets its port: the backend lists ports and
 * links from two different sources.
 */
export function serialPortIndex(inventory) {
  const entries = new Map();
  const add = (port, description = '') => {
    if (!entries.has(port)) entries.set(port, { port, description, byId: [], byPath: [] });
    const entry = entries.get(port);
    if (!entry.description && description) entry.description = description;
    return entry;
  };

  for (const item of inventory?.Ports || []) {
    const port = typeof item === 'string' ? item : item?.Port;
    if (port) add(port, item?.Description || '');
  }

  const links = {};
  for (const [list, key] of [
    [inventory?.ByIdLinks, 'byId'],
    [inventory?.ByPathLinks, 'byPath'],
  ]) {
    for (const link of list || []) {
      if (!link?.Path) continue;
      const target = link.ResolvedPort || '';
      links[link.Path] = target;
      if (target) add(target)[key].push(link.Path);
    }
  }

  const ports = [...entries.values()].sort(byPortName);
  for (const entry of ports) entry.chip = serialAdapterChip(entry);
  // Identical adapters without a serial number share one by-id link, which names only one of
  // them; the twin with the same description is the same chip.
  for (const entry of ports) {
    if (entry.chip || !entry.description) continue;
    const twin = ports.find((other) => other.chip && other.description === entry.description);
    if (twin) entry.chip = twin.chip;
  }
  return { ports, links };
}

/** The physical port a configured path stands for, or null when nothing detected matches. */
export function resolveSerialPort(index, path) {
  if (!path || !index) return null;
  if (index.ports.some((entry) => entry.port === path)) return path;
  return index.links[path] || null;
}

/**
 * The path to write into the profile for a port: a udev link survives a replug, the numbered
 * kernel name does not. by-id names the adapter, so it follows the device to another socket -
 * except for identical adapters without a serial number (typical CH34x), which udev cannot
 * tell apart and gives a single by-id link for both. Those get by-path, which names the socket.
 */
export function preferredPortPath(entry, ports = []) {
  if (!entry) return '';
  const twin =
    entry.description &&
    ports.some((other) => other.port !== entry.port && other.description === entry.description);
  if (entry.byId.length && !twin) return entry.byId[0];
  return entry.byPath[0] || entry.byId[0] || entry.port;
}

/**
 * What the running INDI driver says about its connection, from a GET /api/indi/properties
 * snapshot. `serial` is false for direct-USB/SDK devices (e.g. ZWO EAF), which publish neither
 * DEVICE_PORT nor CONNECTION_MODE and never use the profile's port.
 */
export function liveSerialState(snapshot) {
  if (!snapshot) return null;
  const properties = Array.isArray(snapshot.Properties) ? snapshot.Properties : [];
  const find = (name) => properties.find((property) => property?.Name === name);
  const portProperty = find('DEVICE_PORT');
  const port = portProperty?.Elements?.find((element) => element?.Name === 'PORT')?.Value;
  return {
    connected: snapshot.Connected === true,
    serial: Boolean(portProperty || find('CONNECTION_MODE')),
    port: typeof port === 'string' ? port : '',
  };
}

/**
 * One device slot (mount, focuser, ...) as far as serial ports are concerned, or null when the
 * slot does not use a serial port: no INDI driver, no device selected, TCP/HTTP mode, or a
 * driver that talks to its hardware directly over USB.
 *
 * Every PINS profile section carries IndiPort '/dev/ttyUSB0' with auto search on by default,
 * so the profile alone would make every focuser and filter wheel look like a serial device;
 * the live driver state is what rules the direct-USB ones out.
 *
 * @param {{ apiAction: string, settings: object, live: object|null, connected: boolean }} slot
 *   `settings` is the profile section, `live` the INDI snapshot of the selected device (its
 *   INDI name is the profile Id), `connected` the device state NINA reports.
 */
export function describeSerialDevice({ apiAction, settings, live, connected }) {
  if (isNativeOnStepX(apiAction, settings)) {
    return {
      apiAction,
      driver: NATIVE_ONSTEPX_ID,
      deviceId: NATIVE_ONSTEPX_ID,
      configuredPort: settings.SerialPort || '',
      autoSearch: false,
      livePort: '',
      connected: Boolean(connected),
    };
  }
  const driver = settings?.IndiDriver;
  if (!driver || driver === 'None' || isSimulatorDriver(driver)) return null;
  if (!settings.Id || settings.Id === NO_DEVICE_ID) return null;
  const mode = settings.IndiConnectionMode || SERIAL_MODE;
  if (mode !== SERIAL_MODE) return null;

  const state = liveSerialState(live);
  if (state && !state.serial) return null;

  return {
    apiAction,
    driver,
    deviceId: String(settings.Id),
    configuredPort: settings.IndiPort || '',
    autoSearch: settings.IndiAutoSearch === true,
    // A connected driver reports the port it really opened, after an auto search as well.
    livePort: state?.connected && state.port ? state.port : '',
    connected: Boolean(connected),
  };
}

/**
 * Slots a free port can be given to: an INDI device is selected, it is not connected (the
 * driver only reads the port on connect) and it is not a direct-USB device.
 */
export function assignableSerialDevices(slots) {
  return (slots || []).filter(({ apiAction, settings, live, connected }) => {
    if (isNativeOnStepX(apiAction, settings)) return !connected;
    const driver = settings?.IndiDriver;
    if (!driver || driver === 'None' || isSimulatorDriver(driver)) return false;
    if (!settings.Id || settings.Id === NO_DEVICE_ID) return false;
    if (connected) return false;
    const state = liveSerialState(live);
    return !state || state.serial;
  });
}

/**
 * Lines the serial devices up with the detected ports.
 *
 * @param {{ ports: Array, links: object }} index  from serialPortIndex()
 * @param {Array} devices  non-null results of describeSerialDevice()
 * @returns {{
 *   ports: Array,     every port worth showing, with its devices and a `shared` flag
 *   missing: Array,   devices set to a path that matches no detected port
 *   searching: Array, devices left to the driver's auto search, not connected
 *   warningCount: number
 * }}
 */
export function analyzeSerialSetup(index, devices) {
  const rows = (index?.ports || []).map((entry) => ({ ...entry, devices: [], shared: false }));
  const rowOf = new Map(rows.map((row) => [row.port, row]));
  const missing = [];
  const searching = [];

  for (const device of devices || []) {
    const path = device.livePort || (device.autoSearch ? '' : device.configuredPort);
    if (!path) {
      searching.push(device);
      continue;
    }
    const row = rowOf.get(resolveSerialPort(index, path));
    if (!row) {
      missing.push({ ...device, path });
      continue;
    }
    // The warning is about the next connect, which uses the profile value.
    const unstableName =
      !device.autoSearch &&
      isNumberedPortName(device.configuredPort) &&
      row.byId.length + row.byPath.length > 0;
    row.devices.push({ ...device, path, unstableName });
  }

  for (const row of rows) {
    // One driver serving two slots on one port (OnStep as mount and focuser) is fine;
    // two drivers on one port fight over it.
    row.shared = new Set(row.devices.map((device) => device.driver)).size > 1;
  }

  // Built-in UARTs (/dev/ttyS*) have no USB device behind them: no description, no udev link.
  const ports = rows.filter(
    (row) => row.devices.length || row.description || row.byId.length || row.byPath.length
  );

  const warningCount =
    missing.length +
    ports.filter((row) => row.shared).length +
    ports.reduce((sum, row) => sum + row.devices.filter((d) => d.unstableName).length, 0);

  return { ports, missing, searching, warningCount };
}

/**
 * The same analysis from the point of view of one device: what concerns it, the connections no
 * device uses, and - apart from that - the other devices. A problem of another device says
 * nothing about why this one does not connect.
 *
 * @param {object} analysis   from analyzeSerialSetup()
 * @param {string} apiAction  the device to look at
 * @returns {{
 *   status: 'missing'|'shared'|'unstable'|'ok'|'searching'|'none',
 *   path: string,      the port it is set to, for 'missing'
 *   ports: Array,      the connection(s) it is set to
 *   freePorts: Array,  connections without a device
 *   others: { ports: Array, missing: Array, searching: Array }
 * }}
 */
export function focusSerialAnalysis(analysis, apiAction) {
  const isFocus = (device) => device.apiAction === apiAction;
  const ports = analysis.ports.filter((row) => row.devices.some(isFocus));
  const missing = analysis.missing.find(isFocus);

  let status = 'none';
  if (missing) status = 'missing';
  else if (ports.some((row) => row.shared)) status = 'shared';
  else if (ports.some((row) => row.devices.some((d) => isFocus(d) && d.unstableName))) {
    status = 'unstable';
  } else if (ports.length) status = 'ok';
  else if (analysis.searching.some(isFocus)) status = 'searching';

  return {
    status,
    path: missing?.path ?? '',
    ports,
    freePorts: analysis.ports.filter((row) => !row.devices.length),
    others: {
      ports: analysis.ports.filter((row) => row.devices.length && !ports.includes(row)),
      missing: analysis.missing.filter((device) => !isFocus(device)),
      searching: analysis.searching.filter((device) => !isFocus(device)),
    },
  };
}
