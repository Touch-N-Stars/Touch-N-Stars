// A PINS rig in the states a night goes through, for the browser tests of the simple mode and the
// main actions. The fake backend answers from `rig`, and useScenario() switches it: which devices
// the profile holds, which are connected, the loaded plan, the pictures taken and the hand marks.
// Nothing here is proof of real PINS or hardware behavior.

import { guiderSettings } from './guiderSettingsFixture.mjs';
import { Refusal } from './fakeBackend.mjs';

const SEQ = 'NINA.Sequencer';

// Event and info names per profile section, in the order "connect all" works through them.
const DEVICES = {
  camera: { section: 'CameraSettings', event: 'CAMERA', path: 'camera' },
  guidecamera: { section: 'GuideCameraSettings', event: 'GUIDECAMERA', path: 'guidecamera' },
  mount: { section: 'TelescopeSettings', event: 'MOUNT', path: 'mount' },
  focuser: { section: 'FocuserSettings', event: 'FOCUSER', path: 'focuser' },
  filter: { section: 'FilterWheelSettings', event: 'FILTERWHEEL', path: 'filterwheel' },
  guider: { section: 'GuiderSettings', event: 'GUIDER', path: 'guider' },
  rotator: { section: 'RotatorSettings', event: 'ROTATOR', path: 'rotator' },
  flatdevice: { section: 'FlatDeviceSettings', event: 'FLAT', path: 'flatdevice' },
  dome: { section: 'DomeSettings', event: 'DOME', path: 'dome' },
  weather: { section: 'WeatherDataSettings', event: 'WEATHER', path: 'weather' },
  switch: { section: 'SwitchSettings', event: 'SWITCH', path: 'switch' },
  safety: { section: 'SafetyMonitorSettings', event: 'SAFETY', path: 'safetymonitor' },
};
export const EIGHT_DEVICES = Object.keys(DEVICES).slice(0, 8);
export const ALL_DEVICES = Object.keys(DEVICES);

const FILTERS = ['L', 'Ha', 'OIII'].map((Name, Id) => ({
  Name,
  Id,
  Position: Id,
  FocusOffset: [0, 12, -35][Id],
  AutoFocusExposureTime: Id === 1 ? 12 : -1,
  AutoFocusFilter: Id === 0,
}));

// A flat panel on the numbered name of a port that also has a by-id link, which the serial port
// overview flags, and a mount left to the driver's auto search. /dev/ttyACM0 is free.
export const SERIAL_SETTINGS = {
  mount: {
    IndiDriver: 'indi_eqmod_telescope',
    IndiConnectionMode: 'CONNECTION_SERIAL',
    IndiPort: '/dev/ttyUSB0',
    IndiBaudRate: 9600,
    IndiAutoSearch: true,
  },
  flatdevice: {
    IndiDriver: 'indi_deepskydad_fp',
    IndiConnectionMode: 'CONNECTION_SERIAL',
    IndiPort: '/dev/ttyUSB0',
    IndiAutoSearch: false,
  },
};
export const SERIAL_PORTS = {
  Ports: [
    { Port: '/dev/ttyACM0', Description: 'Pegasus Astro - PPBA' },
    { Port: '/dev/ttyUSB0', Description: 'FT232R' },
  ],
  ByIdLinks: [
    { Path: '/dev/serial/by-id/usb-FTDI_FT232R_A10K-if00-port0', ResolvedPort: '/dev/ttyUSB0' },
  ],
  ByPathLinks: [],
};

export const RIG_PROFILE_ID = 'rig-profile';
const EMPTY_PROFILE_SECTION = { Id: 'No_Device' };
function profileFor({ guiderInfo, profileId, devices, coolingPreset, guideCamera, optics }) {
  const profile = {
    Id: profileId,
    Name: 'Main rig',
    AstrometrySettings: { Latitude: 48.1, Longitude: 11.6, Elevation: 520 },
    // One of the presets of utils/meridianFlipPresets.js and utils/coolingPresets.js, so neither
    // asks for its one-time choice.
    MeridianFlipSettings: {
      PauseTimeBeforeMeridian: 0,
      MinutesAfterMeridian: 5,
      MaxMinutesAfterMeridian: 15,
    },
    PlateSolveSettings: { PlateSolverType: 'ASTAP', ExposureTime: 2, Gain: -1, Binning: 1 },
  };
  for (const [name, { section }] of Object.entries(DEVICES)) {
    profile[section] = devices.includes(name)
      ? { Id: `${name}-1`, ...SERIAL_SETTINGS[name] }
      : { ...EMPTY_PROFILE_SECTION };
  }
  profile.GuiderSettings = {
    GuiderName: devices.includes('guider')
      ? (guiderInfo?.DeviceId ?? 'InternalGuider')
      : 'No_Guider',
  };
  Object.assign(profile.CameraSettings, {
    Gain: 100,
    // 0 and 0 match no preset, so the simple mode asks for the choice
    CoolingDuration: coolingPreset ? 5 : 0,
    WarmingDuration: coolingPreset ? 10 : 0,
    Temperature: -10,
  });
  if (!guideCamera) profile.GuideCameraSettings = { ...EMPTY_PROFILE_SECTION };
  profile.FilterWheelSettings.FilterWheelFilters = FILTERS;
  Object.assign(profile.FocuserSettings, {
    AutoFocusExposureTime: 4,
    UseFilterWheelOffsets: true,
  });
  if (optics) {
    profile.CameraSettings.PixelSize = 3.76;
    profile.TelescopeSettings.FocalLength = 600;
    profile.FramingAssistantSettings = { CameraWidth: 6248, CameraHeight: 4176 };
  }
  return profile;
}

const CAMERA_WARM = {
  Connected: true,
  Name: 'ZWO ASI2600MM Pro',
  CanSetTemperature: true,
  CoolerOn: false,
  TempChangeRunning: false,
  Temperature: 8.2,
  TargetTemp: -10,
  TemperatureSetPoint: 8.2,
  IsExposing: false,
  BinningModes: [],
  ReadoutModes: [],
  XSize: 6248,
  YSize: 4176,
};
const CAMERA_COLD = {
  ...CAMERA_WARM,
  CoolerOn: true,
  Temperature: -10,
  TemperatureSetPoint: -10,
};
const MOUNT_PARKED = {
  Connected: true,
  Name: 'EQMod Mount',
  AtPark: true,
  TrackingEnabled: false,
  Slewing: false,
  TrackingMode: 'Stopped',
  CanPark: true,
  CanSetPark: true,
  CanFindHome: true,
  CanSetTrackingEnabled: true,
  CanMovePrimaryAxis: true,
  CanMoveSecondaryAxis: true,
  Altitude: 45,
  Azimuth: 120,
};
const MOUNT_TRACKING = {
  ...MOUNT_PARKED,
  AtPark: false,
  TrackingEnabled: true,
  TrackingMode: 'Siderial',
};

const DOME_CLOSED = {
  Connected: true,
  Name: 'Dome',
  ShutterStatus: 'ShutterClosed',
  CanSetShutter: true,
  CanSetAzimuth: true,
  CanSyncAzimuth: true,
  CanFindHome: true,
  CanPark: true,
  CanSetPark: true,
  AtHome: false,
  AtPark: false,
  Slewing: false,
  Azimuth: 182.4,
  IsFollowing: false,
  IsSynchronized: false,
};

const infoOf = {
  camera: (rig) => ({
    ...(rig.cold ? CAMERA_COLD : CAMERA_WARM),
    IsExposing: rig.running,
    ...rig.camera,
  }),
  guidecamera: () => ({ Connected: true, Name: 'ZWO ASI120MM Mini', BinningModes: [] }),
  mount: (rig) => (rig.parked ? MOUNT_PARKED : MOUNT_TRACKING),
  focuser: () => ({ Connected: true, Name: 'ZWO EAF', Position: 12345, IsMoving: false }),
  filter: () => ({
    Connected: true,
    Name: 'ZWO EFW',
    SelectedFilter: FILTERS[0],
    AvailableFilters: FILTERS,
  }),
  guider: (rig) => ({
    Connected: true,
    Name: 'Internal Guider',
    DeviceId: 'InternalGuider',
    State: rig.running ? 'Guiding' : 'Stopped',
    ...rig.guiderInfo,
  }),
  rotator: (rig) => ({
    Connected: true,
    Name: 'Falcon Rotator',
    Position: 12,
    MechanicalPosition: 12.3,
    CanReverse: true,
    ...rig.rotator,
  }),
  flatdevice: (rig) => ({
    Connected: true,
    Name: 'Flat panel',
    MaxBrightness: 255,
    Brightness: 0,
    ...rig.flatPanel,
  }),
  dome: (rig) => ({ ...DOME_CLOSED, ...rig.dome }),
  weather: () => ({ Connected: true, Name: 'Weather' }),
  switch: (rig) => ({
    Connected: true,
    Name: 'Power box',
    WritableSwitches: rig.switches ?? [],
    ReadonlySwitches: rig.gauges ?? [],
  }),
  safety: () => ({ Connected: true, Name: 'Safety', IsSafe: true }),
};

// --- Plan ---------------------------------------------------------------------------------------
const item = (Id, type, Status, extra = {}) => ({
  Id,
  Name: type.split('.').at(-1),
  FullTypeName: `${SEQ}.${type}`,
  Status,
  ...extra,
});

/** The text the plugin sends for the target of a container: whole seconds, J2000. */
export function targetText(raDeg, decDeg, rotation) {
  const parts = (value) => {
    const seconds = Math.round(value * 3600);
    return [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((part) =>
      String(Math.floor(part)).padStart(2, '0')
    );
  };
  const [hours, raMinutes, raSeconds] = parts(raDeg / 15);
  const [degrees, decMinutes, decSeconds] = parts(Math.abs(decDeg));
  const sign = decDeg < 0 ? '-' : '';
  return `RA: ${hours}:${raMinutes}:${raSeconds}; Dec: ${sign}${degrees}° ${decMinutes}' ${decSeconds}"; Epoch: J2000; Position Angle: ${rotation}`;
}

/**
 * One target with one exposure row; `exposures: false` is a target without any,
 * `guiding: false` one that is not guided, `flip: false` a
 * plan without the meridian flip trigger.
 */
export function planTree({
  completed = 0,
  iterations = 20,
  running = false,
  exposures = true,
  guiding = true,
  flip = true,
}) {
  const done = completed >= iterations;
  const status = running ? 'RUNNING' : done ? 'FINISHED' : 'CREATED';
  const reached = running || done ? 'FINISHED' : 'CREATED';
  const coordinates = {
    RAHours: 0,
    RAMinutes: 42,
    RASeconds: 44,
    DecDegrees: 41,
    DecMinutes: 16,
    DecSeconds: 7,
  };
  const exposure = item('m31-l', 'SequenceItem.Imaging.SmartExposure', status, {
    Items: [
      item('m31-l-filter', 'SequenceItem.FilterWheel.SwitchFilter', status, { ComboBoxText: 'L' }),
      item('m31-l-exposure', 'SequenceItem.Imaging.TakeExposure', status, {
        ExposureTime: 120,
        Gain: 100,
        Offset: 10,
        ImageType: 'LIGHT',
        Binning: { X: 1, Y: 1 },
      }),
    ],
    Triggers: [],
    Conditions: [
      item('m31-l-loop', 'Conditions.LoopCondition', status, {
        Iterations: iterations,
        CompletedIterations: completed,
      }),
    ],
  });
  const target = item('m31', 'Container.DeepSkyObjectContainer', status, {
    Name: 'M 31',
    Target: 'RA: 00:42:44; Dec: 41° 16\' 07"; Epoch: J2000; Position Angle: 0',
    Items: [
      item('m31-center', 'SequenceItem.Platesolving.Center', reached, {
        Inherited: true,
        Coordinates: coordinates,
      }),
      ...(guiding ? [item('m31-guiding', 'SequenceItem.Guider.StartGuiding', reached)] : []),
      ...(exposures ? [exposure] : []),
    ],
    Triggers: [item('m31-af', 'Trigger.Autofocus.AutofocusAfterFilterChange', 'CREATED')],
    Conditions: [],
  });
  return [
    {
      Id: 'global',
      GlobalTriggers: flip
        ? [
            item('flip', 'Trigger.MeridianFlip.MeridianFlipTrigger', 'CREATED', {
              MinutesAfterMeridian: 5,
              MaxMinutesAfterMeridian: 15,
            }),
          ]
        : [],
    },
    item('start', 'Container.StartAreaContainer', reached, {
      Name: 'Start',
      Items: [item('unpark', 'SequenceItem.Telescope.UnparkScope', reached)],
      Triggers: [],
      Conditions: [],
    }),
    item('targets', 'Container.TargetAreaContainer', status, {
      Name: 'Targets',
      Items: [target],
      Triggers: [],
      Conditions: [],
    }),
    item('end', 'Container.EndAreaContainer', 'CREATED', {
      Name: 'End',
      Items: [
        item('park', 'SequenceItem.Telescope.ParkScope', done ? 'FINISHED' : 'CREATED'),
        item('warm', 'SequenceItem.Camera.WarmCamera', 'CREATED', { Duration: 10 }),
      ],
      Triggers: [],
      Conditions: [],
    }),
  ];
}

const EMPTY_PLAN = planTree({}).map((area) =>
  area.Id === 'targets' ? { ...area, Items: [] } : area
);

function statusEntries(items, entries = []) {
  for (const entry of items ?? []) {
    if (entry.Status) entries.push({ Id: entry.Id, Status: entry.Status });
    for (const list of [entry.Items, entry.Triggers, entry.Conditions, entry.GlobalTriggers]) {
      statusEntries(list, entries);
    }
  }
  return entries;
}

/** The key a night's hand marks are stored under, see nightKey() in src/utils/simpleMode.js. */
export function nightKey(date = new Date()) {
  const evening = new Date(date.getTime() - 12 * 3600 * 1000);
  const pad = (value) => String(value).padStart(2, '0');
  return `${evening.getFullYear()}-${pad(evening.getMonth() + 1)}-${pad(evening.getDate())}`;
}

const pictures = (count) =>
  Array.from({ length: count }, (_, index) => ({
    Id: `rig-${index}`,
    Filename: `M31_L_${String(index + 1).padStart(4, '0')}.fits`,
    Date: new Date(Date.now() - (count - index) * 130000).toISOString(),
    ImageType: 'LIGHT',
    TargetName: 'M 31',
    Filter: 'L',
    ExposureTime: 120,
    HFR: 2.1,
    Stars: 900,
    Mean: 1200,
    Temperature: -10,
    Gain: 100,
    Offset: 50,
    RmsText: 'Tot: 0.62"',
  }));

// --- Scenarios ------------------------------------------------------------------------------------
/** The built-in guider while it guides on a star of the given signal. */
export const guiding = (snr = 34.5, extra = {}) => ({
  guider: {
    state: 'Guiding',
    exposureSeconds: 2,
    primaryStar: { x: 640, y: 480, snr, hfd: 2.4, mass: 41000 },
    starsUsed: 7,
    starCount: 9,
    lastProcessingMs: 38,
    windowStats: {
      frames: 100,
      rmsTotalArcsec: 0.62,
      rmsRaArcsec: 0.41,
      rmsDecArcsec: 0.46,
      rmsTotalPx: 0.21,
      rmsRaPx: 0.14,
      rmsDecPx: 0.16,
    },
    ...extra,
  },
});

/** Another guider of N.I.N.A. in place of the built-in one, PHD2 by default. */
export const otherGuider = (State, DeviceId = 'PHD2_Single') => ({
  guiderInfo: {
    DeviceId,
    Name: DeviceId,
    State,
    RMSError: {
      Total: { Pixel: 0.21, Arcseconds: 0.62 },
      RA: { Pixel: 0.14, Arcseconds: 0.41 },
      Dec: { Pixel: 0.16, Arcseconds: 0.46 },
    },
  },
});

/** Changes that add a connected device to the eight of a scenario. */
export const withDevice = (device) => ({
  devices: [...EIGHT_DEVICES, device],
  connected: [...EIGHT_DEVICES, device],
});

/** Changes that add a dome to a scenario, in the state given. */
export const withDome = (dome = {}) => ({ ...withDevice('dome'), dome });
const PREPARED = { connected: EIGHT_DEVICES, cold: true, parked: false, calibrated: true };
const FOCUS_AND_POLAR = { focus: 'done', polar: 'done' };

/**
 * `action` the label of the main action (English), as the start page and the tests name it.
 * `tap` is a button to tap first, with the text that shows it has worked.
 */
export const SCENARIOS = {
  'no-devices': { devices: [], action: 'Open the setup assistant' },
  'eight-disconnected': { action: 'Connect everything' },
  'twelve-disconnected': { devices: ALL_DEVICES, action: 'Connect everything' },
  'one-disconnected': {
    connected: EIGHT_DEVICES.filter((name) => name !== 'focuser'),
    parked: true,
    action: 'Connect everything',
  },
  // "Connect everything" was tapped, and the camera did not answer
  'connection-failed': {
    connected: EIGHT_DEVICES.filter((name) => name !== 'camera'),
    parked: true,
    tap: { label: 'Connect everything', until: 'Camera: Could not connect' },
    action: 'Connect everything',
  },
  'cool-setup': {
    connected: EIGHT_DEVICES,
    parked: true,
    coolingPreset: false,
    action: 'Use “Gentle”',
  },
  cool: { connected: EIGHT_DEVICES, parked: true, action: 'Cool to -10 °C' },
  mount: { ...PREPARED, parked: true, action: 'Unpark and start tracking' },
  'focus-setup': { ...PREPARED, hocusFocus: true, action: 'Set up autofocus' },
  focus: { ...PREPARED, action: 'Start autofocus' },
  'focus-running': { ...PREPARED, autofocusRunning: true, action: 'Cancel autofocus' },
  polar: { ...PREPARED, marks: { focus: 'done' }, action: 'Open polar alignment' },
  guide: {
    ...PREPARED,
    calibrated: false,
    marks: FOCUS_AND_POLAR,
    action: 'Calibrate once (about 3 min)',
  },
  target: { ...PREPARED, marks: FOCUS_AND_POLAR, action: 'Choose a target in the SkyAtlas' },
  'plan-incomplete': {
    ...PREPARED,
    marks: FOCUS_AND_POLAR,
    plan: planTree({ exposures: false }),
    action: 'Edit plan',
  },
  'plan-ready': {
    ...PREPARED,
    marks: FOCUS_AND_POLAR,
    plan: planTree({}),
    action: 'Start taking pictures',
  },
  // Something to check before the start, which then says so itself
  'plan-notes': {
    ...PREPARED,
    marks: FOCUS_AND_POLAR,
    plan: planTree({ flip: false }),
    action: 'Start taking pictures',
  },
  // The same action with every step listed above it
  'all-steps': {
    ...PREPARED,
    marks: FOCUS_AND_POLAR,
    plan: planTree({}),
    tap: { label: 'All steps and more', until: 'Show less' },
    action: 'Start taking pictures',
  },
  'plan-ready-picture': {
    ...PREPARED,
    marks: FOCUS_AND_POLAR,
    plan: planTree({ completed: 4 }),
    pictures: 4,
    action: 'Start taking pictures',
  },
  running: {
    ...PREPARED,
    marks: FOCUS_AND_POLAR,
    plan: planTree({ completed: 4, running: true }),
    running: true,
    pictures: 4,
    action: 'Stop',
  },
  'finished-flats': {
    ...PREPARED,
    marks: FOCUS_AND_POLAR,
    plan: planTree({ completed: 20 }),
    pictures: 20,
    action: 'Take flats',
  },
  finished: {
    ...PREPARED,
    marks: { ...FOCUS_AND_POLAR, flats: 'skipped' },
    plan: planTree({ completed: 20 }),
    pictures: 20,
    action: 'End the night',
  },
  ended: {
    ...PREPARED,
    parked: true,
    cold: false,
    marks: { ...FOCUS_AND_POLAR, flats: 'skipped', end: 'done' },
    plan: planTree({ completed: 20 }),
    pictures: 20,
    action: 'Shut down the rig',
  },
};

const FLAT_FILTERS = [
  ['L', 'success', 20],
  ['Ha', 'running', 12],
  ['OIII', 'pending', 0],
];
const flatRun = (State, filters, extra) => ({
  Workflow: 2,
  RunId: `flats-${State}`,
  State,
  Type: 'flats',
  TotalIterations: 20,
  TotalFilters: 3,
  BitDepth: 16,
  Filters: filters.map(([FilterName, state, Completed], FilterId) => ({
    FilterId,
    FilterName,
    State: state,
    Completed,
    Count: 20,
    DarkState: 'none',
  })),
  ...extra,
});
export const FLAT_RUN_RUNNING = flatRun('Running', FLAT_FILTERS, {
  CompletedIterations: 12,
  CompletedFilters: 1,
  CurrentFilterId: 1,
  CurrentFilterName: 'Ha',
  CurrentADU: 22900,
});
export const FLAT_RUN_FAILED = flatRun(
  'Finished',
  FLAT_FILTERS.map(([name], index) => [
    name,
    index === 1 ? 'dim' : 'success',
    index === 1 ? 0 : 20,
  ]),
  { CompletedIterations: 40, TotalIterations: 60, CompletedFilters: -1 }
);

const DEFAULTS = {
  profileId: RIG_PROFILE_ID,
  devices: EIGHT_DEVICES,
  connected: [],
  // Devices that do not connect when asked to
  refuses: ALL_DEVICES,
  // Devices that do not disconnect when asked to
  refusesDisconnect: [],
  // A promise here holds the profile back until it resolves, `profileFails` refuses it
  profileGate: null,
  profileFails: false,
  // Nothing answers any more
  down: false,
  cold: false,
  parked: false,
  calibrated: false,
  running: false,
  plan: EMPTY_PLAN,
  pictures: 0,
  marks: {},
  tap: null,
  coolingPreset: true,
  guideCamera: true,
  hocusFocus: false,
  autofocusRunning: false,
  // The status of a flat run, null = none
  flatRun: null,
  // Overrides of the status of the built-in guider
  guider: {},
  // Settings of the built-in guider that are not at their default
  guiderSettings: {},
  // Another guider than the built-in one
  guiderInfo: null,
  // Overrides of the closed dome
  dome: {},
  // Pixel size, focal length and sensor size in the profile, so that a camera frame can be drawn
  optics: false,
  // An error text here refuses the change of a sequence target
  refusesTarget: null,
  // A promise here keeps the app waiting for the sequence
  planGate: null,
};

// --- Fake backend -----------------------------------------------------------------------------------
/**
 * Routes of one switchable rig for startFakeBackend(). Without a scenario (null) every route
 * answers undefined and falls through to the 404, so other tests keep their disconnected state.
 * @param {() => Buffer} readPicture the bytes every image route answers with
 */
export function createRig(readPicture) {
  let rig = null;
  let pictureList = [];
  const when = (answer) => (query) => (rig && !rig.down ? answer(query) : undefined);
  // Connects or disconnects a device as the backend would see it, without the app asking.
  const setConnected = (name, connected) => {
    rig.connected = rig.connected.filter((other) => other !== name);
    if (connected) rig.connected.push(name);
    rig.events.push({
      Event: `${DEVICES[name].event}-${connected ? 'CONNECTED' : 'DISCONNECTED'}`,
      Time: new Date().toISOString(),
    });
  };

  const routes = {
    '/v2/api/version/pins': when(() => '1.0.0'),
    '/v2/api/event-history': when(() => rig.events),
    '/api/indi/serialports': when(() => SERIAL_PORTS),
    '/v2/api/profile/show': when(async (query) => {
      await rig.profileGate;
      if (rig.profileFails) return new Refusal('No profile yet', 500);
      const profile = profileFor(rig);
      return query.get('active') === 'true'
        ? profile
        : [{ Id: profile.Id, Name: profile.Name, IsActive: true }];
    }),
    '/v2/api/image-history': when((query) =>
      query.get('count') === 'true' ? pictureList.length : pictureList
    ),
    '/v2/api/sequence/json': when(() => rig.plan),
    // Like the real one: addresses the target by its position and leaves everything below it alone
    '/v2/api/sequence/set-target': when((query) => {
      if (rig.refusesTarget) return new Refusal(rig.refusesTarget, 409);
      const [name, ra, dec, rotation, index] = ['name', 'ra', 'dec', 'rotation', 'index'].map(
        (key) => (key === 'name' ? query.get(key) : Number(query.get(key)))
      );
      rig.targetWrites.push({ name, ra, dec, rotation, index });
      const target = rig.plan.find((area) => area.Id === 'targets').Items[index];
      target.Name = name;
      target.Target = targetText(ra, dec, rotation);
      return 'Target updated';
    }),
  };
  // The plugin server answers with bare JSON, see startFakeBackend().
  const pluginRoutes = {
    '/api/version': () => (rig?.down ? undefined : { version: '99.0.0.0' }),
    '/api/sequence/current': when(async () => {
      await rig.planGate;
      return rig.plan;
    }),
    '/api/sequence/status': when(() => ({
      Revision: rig.name,
      Running: rig.running,
      Items: statusEntries(rig.plan),
    })),
    '/api/autofocus/info': when(() => ({
      Success: true,
      autofocus_running: rig.autofocusRunning,
      afError: false,
    })),
    '/api/hocusfocus/status': when(() => (rig.hocusFocus ? { Success: true } : undefined)),
    '/api/flats/status': when(() => ({
      Success: true,
      Response: rig.flatRun ?? { Workflow: 2, State: 'Idle', Filters: [] },
    })),
    '/api/internal-guider/status': when(() => ({
      response: {
        available: true,
        connected: rig.connected.includes('guider'),
        deviceId: 'InternalGuider',
        deviceName: 'Internal Guider',
        isNative: true,
        reason: null,
        status: {
          state: rig.running ? 'Guiding' : 'Stopped',
          isCalibrated: rig.calibrated,
          ...rig.guider,
        },
      },
    })),
    '/api/internal-guider/settings': when(() => ({
      response: guiderSettings(rig.guiderSettings, rig.connected.includes('guider')),
    })),
  };
  pluginRoutes['/api/phd2/all-info'] = when(() =>
    rig.guiderInfo?.DeviceId === 'PHD2_Single'
      ? {
          Success: true,
          Response: {
            Connection: { IsConnected: true },
            Status: { AppState: rig.guiderInfo.State },
            StarLostInfo: null,
            EquipmentProfiles: ['Main rig'],
            StarImage: { Available: false },
            StarInfo: null,
          },
        }
      : undefined
  );
  routes['/v2/api/equipment/guider/start'] = when((query) => {
    rig.guiderCommands.push(`start ${query.get('calibrate')}`);
    return 'Guiding started';
  });
  // Refuses, so that a test sees whether the page says so
  routes['/v2/api/equipment/guider/stop'] = when(() => {
    rig.guiderCommands.push('stop');
    return new Refusal('The guider does not answer', 409);
  });
  // Like N.I.N.A.: says yes at once, whether or not the dome then moves
  for (const command of ['open', 'close', 'stop', 'home', 'park', 'slew', 'set-park-position']) {
    routes[`/v2/api/equipment/dome/${command}`] = when((query) => {
      rig.domeCommands.push([command, query.get('azimuth')].filter(Boolean).join(' '));
      return 'Accepted';
    });
  }
  for (const [name, { path }] of Object.entries(DEVICES)) {
    routes[`/v2/api/equipment/${path}/info`] = when(() =>
      rig.connected.includes(name)
        ? { DeviceId: `${name}-1`, ...infoOf[name](rig) }
        : { Connected: false }
    );
    routes[`/v2/api/equipment/${path}/list-devices`] = when(() =>
      name === 'guider'
        ? [{ Id: 'InternalGuider', DisplayName: 'Internal Guider' }]
        : [{ Id: `${name}-1`, DisplayName: infoOf[name](rig).Name, Category: 'INDI' }]
    );
    routes[`/v2/api/equipment/${path}/connect`] = when(() => {
      rig.connectRequests.push(name);
      if (rig.connected.includes(name)) return 'Connected';
      if (rig.refuses.includes(name)) return new Refusal('Failed to connect device');
      setConnected(name, true);
      return 'Connected';
    });
    routes[`/v2/api/equipment/${path}/disconnect`] = when(() => {
      if (rig.refusesDisconnect.includes(name)) return new Refusal('Failed to disconnect device');
      if (rig.connected.includes(name)) setConnected(name, false);
      return 'Disconnected';
    });
  }
  for (let index = 0; index < 20; index++) {
    routes[`/v2/api/image/${index}`] = when(() =>
      index < pictureList.length ? readPicture() : undefined
    );
  }

  return {
    routes,
    pluginRoutes,
    setConnected,
    /** The rig in use; a test may change it. */
    current: () => rig,
    useScenario(name, changes = {}) {
      rig = name
        ? {
            ...DEFAULTS,
            ...SCENARIOS[name],
            ...changes,
            name,
            events: [],
            connectRequests: [],
            targetWrites: [],
            domeCommands: [],
            guiderCommands: [],
          }
        : null;
      if (rig) {
        rig.connected = [...rig.connected];
        rig.events = rig.connected.map((device, index) => ({
          Event: `${DEVICES[device].event}-CONNECTED`,
          Time: new Date(Date.UTC(2026, 0, 1, 20, index)).toISOString(),
        }));
      }
      pictureList = rig ? pictures(rig.pictures) : [];
      return rig;
    },
  };
}
