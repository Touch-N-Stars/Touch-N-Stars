import test from 'node:test';
import assert from 'node:assert/strict';

const { physicalSerialPorts, autoSerialPort, serialPortLabel } =
  await import('@/utils/serialPorts');

// What availableSerialPorts() makes of one plugged-in FTDI adapter.
const ONE_DEVICE = [
  { Port: '/dev/ttyUSB0', Description: 'FT232R' },
  { Port: '', Description: '', separator: true, label: '─── by-id ───' },
  { Port: '/dev/serial/by-id/usb-FTDI_FT232R-if00-port0', Description: '' },
  { Port: '', Description: '', separator: true, label: '─── by-path ───' },
  { Port: '/dev/serial/by-path/platform-xhci-usb-0:1:1.0-port0', Description: '' },
];

test('lists every device once, without the by-id and by-path links', () => {
  assert.deepEqual(physicalSerialPorts(ONE_DEVICE), [
    { Port: '/dev/ttyUSB0', Description: 'FT232R' },
  ]);
});

test('copes with a missing list', () => {
  assert.deepEqual(physicalSerialPorts(undefined), []);
});

test('takes the only device when no port is set', () => {
  assert.equal(autoSerialPort(physicalSerialPorts(ONE_DEVICE), ''), '/dev/ttyUSB0');
});

test('never replaces a port the profile already has', () => {
  assert.equal(autoSerialPort(physicalSerialPorts(ONE_DEVICE), '/dev/onstep'), null);
});

test('asks when several devices are plugged in', () => {
  const ports = [{ Port: '/dev/ttyUSB0' }, { Port: '/dev/ttyACM0' }];
  assert.equal(autoSerialPort(ports, ''), null);
});

test('names the device next to the port when the backend knows it', () => {
  assert.equal(
    serialPortLabel({ Port: '/dev/ttyUSB0', Description: 'FT232R' }),
    '/dev/ttyUSB0 – FT232R'
  );
  assert.equal(serialPortLabel({ Port: '/dev/ttyACM0', Description: '' }), '/dev/ttyACM0');
});

const {
  serialPortIndex,
  resolveSerialPort,
  preferredPortPath,
  liveSerialState,
  describeSerialDevice,
  assignableSerialDevices,
  analyzeSerialSetup,
  isNumberedPortName,
  serialAdapterChip,
  canUseSerialPort,
  focusSerialAnalysis,
} = await import('@/utils/serialPorts');

// GET /api/indi/serialports on a Pi with a mount adapter, a power box and the built-in UART.
const INVENTORY = {
  Ports: [
    { Port: '/dev/ttyUSB0', Description: 'FTDI - FT232R USB UART' },
    { Port: '/dev/ttyACM0', Description: 'Pegasus Astro - PPBA' },
    { Port: '/dev/ttyS0', Description: '' },
  ],
  ByIdLinks: [
    {
      Path: '/dev/serial/by-id/usb-FTDI_FT232R_A10K-if00-port0',
      ResolvedPort: '/dev/ttyUSB0',
    },
    { Path: '/dev/serial/by-id/usb-Pegasus_PPBA-if00', ResolvedPort: '/dev/ttyACM0' },
  ],
  ByPathLinks: [
    { Path: '/dev/serial/by-path/platform-xhci-usb-0:1:1.0-port0', ResolvedPort: '/dev/ttyUSB0' },
  ],
};

// A PINS profile section as NINA serializes it.
const section = (overrides = {}) => ({
  Id: 'EQMod Mount',
  IndiDriver: 'indi_eqmod_telescope',
  IndiConnectionMode: 'CONNECTION_SERIAL',
  IndiPort: '/dev/ttyUSB0',
  IndiAutoSearch: false,
  ...overrides,
});

// GET /api/indi/properties?device=... for a serial driver.
const snapshot = ({ connected = false, port = '/dev/ttyUSB0', serial = true } = {}) => ({
  Device: 'EQMod Mount',
  Connected: connected,
  Properties: serial
    ? [
        { Name: 'CONNECTION_MODE', Elements: [{ Name: 'CONNECTION_SERIAL', Value: true }] },
        { Name: 'DEVICE_PORT', Elements: [{ Name: 'PORT', Value: port }] },
      ]
    : [{ Name: 'CONNECTION', Elements: [{ Name: 'CONNECT', Value: connected }] }],
});

const describe = (overrides = {}, live = null, connected = false) =>
  describeSerialDevice({
    apiAction: 'mountAction',
    settings: section(overrides),
    live,
    connected,
  });

test('index attaches the udev links to their physical port', () => {
  const index = serialPortIndex(INVENTORY);
  const usb0 = index.ports.find((entry) => entry.port === '/dev/ttyUSB0');
  assert.deepEqual(usb0.byId, ['/dev/serial/by-id/usb-FTDI_FT232R_A10K-if00-port0']);
  assert.deepEqual(usb0.byPath, ['/dev/serial/by-path/platform-xhci-usb-0:1:1.0-port0']);
  assert.equal(resolveSerialPort(index, '/dev/serial/by-id/usb-Pegasus_PPBA-if00'), '/dev/ttyACM0');
  assert.equal(resolveSerialPort(index, '/dev/ttyUSB0'), '/dev/ttyUSB0');
  assert.equal(resolveSerialPort(index, '/dev/onstep'), null);
});

test('index adds a port that only a link names, and copes with a missing answer', () => {
  const index = serialPortIndex({
    Ports: [],
    ByIdLinks: [{ Path: '/dev/serial/by-id/x', ResolvedPort: '/dev/ttyUSB3' }],
  });
  assert.deepEqual(
    index.ports.map((entry) => entry.port),
    ['/dev/ttyUSB3']
  );
  assert.deepEqual(serialPortIndex(undefined).ports, []);
  // Older plugin versions answered with plain strings.
  assert.equal(serialPortIndex({ Ports: ['/dev/ttyUSB0'] }).ports[0].port, '/dev/ttyUSB0');
});

test('generic USB-serial chips are recognised, self-named devices keep their name', () => {
  // Answer of the test Pi: a CH340 without manufacturer string, so udev uses the vendor id.
  const pi = serialPortIndex({
    Ports: [{ Port: '/dev/ttyUSB0', Description: 'USB Serial' }],
    ByIdLinks: [
      {
        Path: '/dev/serial/by-id/usb-1a86_USB_Serial-if00-port0',
        ResolvedPort: '/dev/ttyUSB0',
      },
    ],
  });
  assert.equal(pi.ports[0].chip, 'ch34x');

  // Two identical CH340s: udev gives them one by-id link, which names only the second.
  const twins = serialPortIndex({
    Ports: [
      { Port: '/dev/ttyUSB0', Description: 'USB Serial' },
      { Port: '/dev/ttyUSB1', Description: 'USB Serial' },
    ],
    ByIdLinks: [
      {
        Path: '/dev/serial/by-id/usb-1a86_USB_Serial-if00-port0',
        ResolvedPort: '/dev/ttyUSB1',
      },
    ],
  });
  assert.deepEqual(
    twins.ports.map((entry) => entry.chip),
    ['ch34x', 'ch34x']
  );

  const index = serialPortIndex(INVENTORY);
  const chipOf = (port) => index.ports.find((entry) => entry.port === port).chip;
  assert.equal(chipOf('/dev/ttyUSB0'), 'ftdi');
  assert.equal(chipOf('/dev/ttyACM0'), '');
  assert.equal(chipOf('/dev/ttyS0'), '');

  assert.equal(
    serialAdapterChip({
      description: '',
      byId: ['/dev/serial/by-id/usb-Silicon_Labs_CP2102_USB_to_UART_Bridge_0001-if00-port0'],
    }),
    'cp210x'
  );
  assert.equal(
    serialAdapterChip({ description: 'Prolific Technology Inc. - USB-Serial Controller' }),
    'prolific'
  );
  assert.equal(
    serialAdapterChip({ description: 'Arduino (www.arduino.cc) - Arduino Uno' }),
    'arduino'
  );
  // Product strings alone are not enough: 'USB Serial' is also what other adapters report.
  assert.equal(serialAdapterChip({ description: 'USB Serial' }), '');
  assert.equal(serialAdapterChip(undefined), '');
});

test("pins' own OnStepX driver sits on its SerialPort, not on the INDI port", () => {
  // The test Pi on 2026-12-14: OnStepX connected on ttyUSB1, while the leftover INDI fields
  // still said ttyUSB0 - where the focuser really was.
  const settings = {
    Id: 'OnStepX',
    IndiDriver: 'indi_lx200_OnStep',
    IndiConnectionMode: 'CONNECTION_SERIAL',
    IndiPort: '/dev/ttyUSB0',
    IndiAutoSearch: false,
    SerialPort: '/dev/ttyUSB1',
  };
  const mount = describeSerialDevice({
    apiAction: 'mountAction',
    settings,
    live: null,
    connected: true,
  });
  assert.equal(mount.configuredPort, '/dev/ttyUSB1');
  assert.equal(mount.autoSearch, false);

  const index = serialPortIndex({
    Ports: [
      { Port: '/dev/ttyUSB0', Description: 'USB Serial' },
      { Port: '/dev/ttyUSB1', Description: 'USB Serial' },
    ],
  });
  const result = analyzeSerialSetup(index, [mount]);
  assert.deepEqual(
    result.ports.map((row) => [row.port, row.devices.map((device) => device.apiAction)]),
    [
      ['/dev/ttyUSB0', []],
      ['/dev/ttyUSB1', ['mountAction']],
    ]
  );

  // Offered for a port only while disconnected, like every other device.
  const slot = { apiAction: 'mountAction', settings, live: null };
  assert.equal(assignableSerialDevices([{ ...slot, connected: true }]).length, 0);
  assert.equal(assignableSerialDevices([{ ...slot, connected: false }]).length, 1);
  // Another mount driver still goes by the INDI fields.
  const indiMount = describe({ Id: 'LX200 OnStep', SerialPort: '/dev/ttyUSB1' });
  assert.equal(indiMount.configuredPort, '/dev/ttyUSB0');
});

test('only numbered kernel names count as unstable', () => {
  assert.equal(isNumberedPortName('/dev/ttyUSB1'), true);
  assert.equal(isNumberedPortName('/dev/ttyACM0'), true);
  assert.equal(isNumberedPortName('/dev/serial/by-id/usb-FTDI'), false);
  assert.equal(isNumberedPortName('/dev/onstep'), false);
});

test('assigning prefers by-id, but by-path for identical adapters', () => {
  const index = serialPortIndex(INVENTORY);
  const usb0 = index.ports.find((entry) => entry.port === '/dev/ttyUSB0');
  assert.equal(
    preferredPortPath(usb0, index.ports),
    '/dev/serial/by-id/usb-FTDI_FT232R_A10K-if00-port0'
  );

  const twins = [
    {
      port: '/dev/ttyUSB0',
      description: 'QinHeng CH340',
      byId: ['/dev/serial/by-id/ch340'],
      byPath: ['/dev/serial/by-path/a'],
    },
    {
      port: '/dev/ttyUSB1',
      description: 'QinHeng CH340',
      byId: [],
      byPath: ['/dev/serial/by-path/b'],
    },
  ];
  assert.equal(preferredPortPath(twins[0], twins), '/dev/serial/by-path/a');
  assert.equal(preferredPortPath(twins[1], twins), '/dev/serial/by-path/b');
  assert.equal(
    preferredPortPath({ port: '/dev/ttyS0', description: '', byId: [], byPath: [] }, []),
    '/dev/ttyS0'
  );
});

test('the live state tells serial drivers from direct-USB ones', () => {
  assert.deepEqual(liveSerialState(snapshot({ connected: true })), {
    connected: true,
    serial: true,
    port: '/dev/ttyUSB0',
  });
  assert.equal(liveSerialState(snapshot({ serial: false })).serial, false);
  assert.equal(liveSerialState(null), null);
});

test('slots without a serial INDI connection are left out', () => {
  assert.equal(describe({ IndiDriver: 'None' }), null);
  assert.equal(describe({ IndiDriver: '' }), null);
  assert.equal(describe({ Id: 'No_Device' }), null);
  assert.equal(describe({ IndiConnectionMode: 'CONNECTION_TCP' }), null);
  // A ZWO EAF keeps the profile default /dev/ttyUSB0 but never uses it.
  assert.equal(describe({}, snapshot({ serial: false })), null);
  assert.notEqual(describe({}), null);
});

test('a connected driver reports the port it really opened', () => {
  const device = describe(
    { IndiAutoSearch: true },
    snapshot({ connected: true, port: '/dev/ttyACM0' }),
    true
  );
  assert.equal(device.livePort, '/dev/ttyACM0');
  assert.equal(device.connected, true);
  // Not connected: the driver's DEVICE_PORT is only its start value.
  assert.equal(describe({}, snapshot({ port: '/dev/ttyACM0' })).livePort, '');
});

test('devices land on their port, also through a link', () => {
  const index = serialPortIndex(INVENTORY);
  const mount = describe({ IndiPort: '/dev/serial/by-id/usb-FTDI_FT232R_A10K-if00-port0' });
  const result = analyzeSerialSetup(index, [mount]);
  const usb0 = result.ports.find((row) => row.port === '/dev/ttyUSB0');
  assert.equal(usb0.devices.length, 1);
  assert.equal(usb0.devices[0].unstableName, false);
  assert.equal(result.warningCount, 0);
  // The built-in UART has nothing behind it and stays hidden; the free power box port shows.
  assert.deepEqual(
    result.ports.map((row) => row.port),
    ['/dev/ttyACM0', '/dev/ttyUSB0']
  );
});

test('a numbered name with a link available is flagged', () => {
  const result = analyzeSerialSetup(serialPortIndex(INVENTORY), [describe()]);
  const usb0 = result.ports.find((row) => row.port === '/dev/ttyUSB0');
  assert.equal(usb0.devices[0].unstableName, true);
  assert.equal(result.warningCount, 1);
});

test('a path that matches no port is reported missing', () => {
  const result = analyzeSerialSetup(serialPortIndex(INVENTORY), [
    describe({ IndiPort: '/dev/ttyUSB1' }),
  ]);
  assert.equal(result.missing.length, 1);
  assert.equal(result.missing[0].path, '/dev/ttyUSB1');
  assert.equal(result.warningCount, 1);
});

test('two drivers on one port are flagged, one driver in two slots is not', () => {
  const index = serialPortIndex(INVENTORY);
  const byId = '/dev/serial/by-id/usb-FTDI_FT232R_A10K-if00-port0';
  const focuser = describeSerialDevice({
    apiAction: 'focusAction',
    settings: section({ Id: 'MoonLite', IndiDriver: 'indi_moonlite_focus', IndiPort: byId }),
    live: null,
    connected: false,
  });
  const shared = analyzeSerialSetup(index, [describe({ IndiPort: byId }), focuser]);
  assert.equal(shared.ports.find((row) => row.port === '/dev/ttyUSB0').shared, true);
  assert.equal(shared.warningCount, 1);

  const onstepFocuser = describeSerialDevice({
    apiAction: 'focusAction',
    settings: section({ Id: 'LX200 OnStep', IndiDriver: 'indi_lx200_OnStep', IndiPort: byId }),
    live: null,
    connected: false,
  });
  const onstepMount = describe({
    Id: 'LX200 OnStep',
    IndiDriver: 'indi_lx200_OnStep',
    IndiPort: byId,
  });
  const fine = analyzeSerialSetup(index, [onstepMount, onstepFocuser]);
  assert.equal(fine.ports.find((row) => row.port === '/dev/ttyUSB0').shared, false);
});

test('auto search without a connection is listed apart, not as missing', () => {
  const result = analyzeSerialSetup(serialPortIndex(INVENTORY), [
    describe({ IndiAutoSearch: true, IndiPort: '/dev/ttyUSB7' }),
  ]);
  assert.equal(result.searching.length, 1);
  assert.equal(result.missing.length, 0);
  assert.equal(result.warningCount, 0);
});

test('only selected, disconnected serial-capable slots can take a port', () => {
  const slots = [
    { apiAction: 'mountAction', settings: section(), live: null, connected: false },
    {
      apiAction: 'focusAction',
      settings: section(),
      live: snapshot({ serial: false }),
      connected: false,
    },
    { apiAction: 'filterAction', settings: section(), live: null, connected: true },
    {
      apiAction: 'rotatorAction',
      settings: section({ IndiDriver: 'None' }),
      live: null,
      connected: false,
    },
    {
      apiAction: 'domeAction',
      settings: section({ IndiConnectionMode: 'CONNECTION_TCP' }),
      live: null,
      connected: false,
    },
  ];
  assert.deepEqual(
    assignableSerialDevices(slots).map((slot) => slot.apiAction),
    ['mountAction', 'domeAction']
  );
});

test('simulators need no cable and are left out', () => {
  const simulator = section({ Id: 'Telescope Simulator', IndiDriver: 'indi_simulator_telescope' });
  assert.equal(
    describeSerialDevice({
      apiAction: 'mountAction',
      settings: simulator,
      live: null,
      connected: false,
    }),
    null
  );
  assert.deepEqual(
    assignableSerialDevices([
      { apiAction: 'mountAction', settings: simulator, live: null, connected: false },
    ]),
    []
  );
});

test('canUseSerialPort follows driver and connection mode, not the profile defaults', () => {
  const can = (settings, action = 'focusAction') =>
    canUseSerialPort(action, {
      IndiPort: '/dev/ttyUSB0',
      IndiConnectionMode: 'CONNECTION_SERIAL',
      ...settings,
    });
  const driver = 'indi_moonlite_focus';
  assert.equal(can({ IndiDriver: driver }), true);
  assert.equal(can({ IndiDriver: driver, IndiConnectionMode: 'CONNECTION_TCP' }), false);
  assert.equal(can({ IndiDriver: 'None' }), false);
  assert.equal(can({ IndiDriver: 'indi_simulator_focus' }), false);
  for (const usbDriver of ['indi_asi_focuser', 'indi_altaircam_wheel', 'indi_oasis_focuser']) {
    assert.equal(can({ IndiDriver: usbDriver }), false, usbDriver);
  }
  assert.equal(can({ Id: 'OnStepX' }, 'mountAction'), true);
});

test('focusSerialAnalysis keeps the problems of other devices apart', () => {
  const index = serialPortIndex({
    Ports: [
      { Port: '/dev/ttyUSB0', Description: 'FT232R' },
      { Port: '/dev/ttyACM0', Description: 'Pegasus Astro - PPBA' },
    ],
    ByIdLinks: [{ Path: '/dev/serial/by-id/usb-FTDI', ResolvedPort: '/dev/ttyUSB0' }],
  });
  const device = (apiAction, configuredPort, extra = {}) => ({
    apiAction,
    driver: `driver-${apiAction}`,
    deviceId: apiAction,
    configuredPort,
    autoSearch: false,
    livePort: '',
    connected: false,
    ...extra,
  });
  const ports = (rows) => rows.map((row) => row.port);

  // The flat panel has the problem, the mount searches its port itself.
  const flat = device('flatdeviceAction', '/dev/ttyUSB0');
  const analysis = analyzeSerialSetup(index, [
    device('mountAction', '', { autoSearch: true }),
    flat,
  ]);
  assert.equal(analysis.warningCount, 1);
  const mount = focusSerialAnalysis(analysis, 'mountAction');
  assert.equal(mount.status, 'searching');
  assert.deepEqual(mount.ports, []);
  assert.deepEqual(ports(mount.freePorts), ['/dev/ttyACM0']);
  assert.deepEqual(ports(mount.others.ports), ['/dev/ttyUSB0']);
  assert.deepEqual(mount.others.searching, []);
  assert.equal(focusSerialAnalysis(analysis, 'flatdeviceAction').status, 'unstable');
  assert.equal(focusSerialAnalysis(analysis, 'domeAction').status, 'none');

  const mountOn = (path) =>
    focusSerialAnalysis(
      analyzeSerialSetup(index, [device('mountAction', path), flat]),
      'mountAction'
    );
  assert.equal(mountOn('/dev/ttyACM9').status, 'missing');
  assert.equal(mountOn('/dev/ttyACM9').path, '/dev/ttyACM9');
  assert.equal(mountOn('/dev/ttyUSB0').status, 'shared');
  assert.equal(mountOn('/dev/ttyACM0').status, 'ok');
});

test('sharesNativeOnStepXPort: the INDI OnStep driver may only use the network beside OnStepX', async () => {
  const { sharesNativeOnStepXPort } = await import('@/utils/serialPorts');
  const nativeMount = { Id: 'OnStepX' };
  const onstep = { IndiDriver: 'indi_lx200_OnStep', IndiConnectionMode: 'CONNECTION_SERIAL' };

  assert.equal(sharesNativeOnStepXPort('focusAction', onstep, nativeMount), true);
  assert.equal(
    sharesNativeOnStepXPort('rotatorAction', { IndiDriver: 'indi_lx200_proxisky' }, nativeMount),
    true,
    'serial is the default mode'
  );
  assert.equal(
    sharesNativeOnStepXPort(
      'focusAction',
      { ...onstep, IndiConnectionMode: 'CONNECTION_TCP' },
      nativeMount
    ),
    false,
    'over the network both run side by side'
  );
  assert.equal(
    sharesNativeOnStepXPort('focusAction', onstep, { Id: 'LX200 OnStep' }),
    false,
    'mount on INDI: the driver is shared, the port is not opened twice'
  );
  assert.equal(
    sharesNativeOnStepXPort('focusAction', { IndiDriver: 'indi_pegasus_upb' }, nativeMount),
    false
  );
  assert.equal(sharesNativeOnStepXPort('mountAction', onstep, nativeMount), false);
  assert.equal(
    sharesNativeOnStepXPort(
      'weatherAction',
      { IndiDriver: 'None' },
      nativeMount,
      'indi_lx200_OnStep'
    ),
    true,
    'the running driver counts, not the slot setting'
  );
  assert.equal(
    sharesNativeOnStepXPort('focusAction', onstep, nativeMount, 'indi_pegasus_upb'),
    false,
    'a stale slot driver does not block another device'
  );
});
