// A simulated PHD2 for the guide graph checks: guiding on a PINS system, with a guide camera
// picture, a lock position and secondary stars at known places, corrections and dithers. It only
// answers reads; whatever else the app asks for is written down by the fake backend as unhandled.
import zlib from 'node:zlib';
import { Refusal } from './fakeBackend.mjs';

const HISTORY_SIZE = 100;
const DITHER_EVERY = 30;

// Stars of the guide camera picture, as a share of its width and height. The first is the one PHD2
// guides on.
const STARS = [
  { x: 0.5, y: 0.45, size: 6 },
  { x: 0.2, y: 0.25, size: 4 },
  { x: 0.8, y: 0.3, size: 4 },
  { x: 0.7, y: 0.8, size: 5 },
];

const ALGORITHM_PARAMS = {
  ra: { minMove: 0.15, aggression: 0.7, hysteresis: 0.1 },
  dec: { minMove: 0.2, aggression: 1, slopeWeight: 5 },
};

const GUIDERS = {
  phd2: { Name: 'PHD2', DeviceId: 'PHD2_Single' },
  native: { Name: 'Internal Guider', DeviceId: 'InternalGuider' },
  other: { Name: 'MGEN-3', DeviceId: 'MGEN3' },
};

export const GRAPH_SCALE = { ARCSECONDS: 'ARCSECONDS', PIXELS: 'PIXELS' };

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  return chunk;
}

/**
 * A gray guide camera picture as PNG: noise, stars, and a bright frame that shows any cropping.
 * `exposure` changes the noise; the app takes a picture for a new one when its file size differs.
 */
export function guideCameraPicture(width, height, exposure = 0) {
  const rows = Buffer.alloc((width + 1) * height);
  let noise = 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      noise = (noise * 48271) % 2147483647;
      let value = 24 + (noise % (14 + exposure));
      for (const star of STARS) {
        const distance = (x - star.x * width) ** 2 + (y - star.y * height) ** 2;
        value += 230 * Math.exp(-distance / (2 * star.size ** 2));
      }
      const onEdge = x < 3 || y < 3 || x >= width - 3 || y >= height - 3;
      rows[y * (width + 1) + 1 + x] = onEdge ? 200 : Math.min(255, value);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per pixel, gray, no alpha
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * PHD2 since the backend started, one guide step a second. `state` changes what it answers:
 * `guider` may be 'native' or 'other' instead of 'phd2', `appState` 'Guiding' or 'Looping', `pins`
 * turns the PINS-only parts off, `scale` is the unit of the RMS, `picture` the size of the guide
 * camera picture and `exposure` its number, `refuseClear` lets clearing the graph fail.
 */
export function createGuidingRig() {
  const startedAt = Date.now();
  const rig = {
    guider: 'phd2',
    pins: true,
    appState: 'Guiding',
    scale: GRAPH_SCALE.ARCSECONDS,
    picture: { width: 800, height: 600 },
    exposure: 0,
    refuseClear: false,
    graphRequests: 0,
    clears: 0,
    clearedAt: 0,
    paramRequests: 0,
  };
  const pictures = new Map();

  const lastStep = () => HISTORY_SIZE + Math.floor((Date.now() - startedAt) / 1000);
  const steps = () => {
    const last = lastStep();
    const first = Math.max(last - HISTORY_SIZE + 1, rig.clearedAt + 1);
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => {
      const id = first + index;
      const ra = 0.5 * Math.sin(id / 3) + 0.2 * Math.sin(id * 1.7);
      const dec = 0.6 * Math.cos(id / 4) + 0.2 * Math.sin(id * 2.3);
      return {
        Id: id,
        RADistanceRawDisplay: ra,
        DECDistanceRawDisplay: dec,
        RADuration: Math.round(-120 * ra),
        DECDuration: Math.round(-90 * dec),
        Dither: id % DITHER_EVERY === 0 ? '1' : 'NaN',
      };
    });
  };
  const rms = (Pixel) => ({ Pixel, Arcseconds: Pixel * 2 });
  const whenPhd2 = (answer) => (query) =>
    rig.guider === 'phd2'
      ? { Success: true, Response: typeof answer === 'function' ? answer(query) : answer }
      : undefined;
  const whenPins = (answer) => (query) => (rig.pins ? whenPhd2(answer)(query) : undefined);
  const starPosition = ({ x, y }) => ({ X: x * rig.picture.width, Y: y * rig.picture.height });

  return {
    state: rig,
    historySize: HISTORY_SIZE,
    lockPosition: () => starPosition(STARS[0]),
    secondaryStars: () => STARS.slice(1).map(starPosition),
    routes: {
      '/v2/api/version/pins': () => (rig.pins ? '1.0.0' : undefined),
      // The app learns from the events which devices are connected
      '/v2/api/event-history': () =>
        ['CAMERA', 'MOUNT', 'GUIDER'].map((device) => ({
          Event: `${device}-CONNECTED`,
          Time: new Date(startedAt).toISOString(),
        })),
      '/v2/api/profile/show': (query) => {
        const profile = {
          Id: 'guiding-1',
          Name: 'Main rig',
          IsActive: true,
          AstrometrySettings: { Latitude: 48.1, Longitude: 11.6, Elevation: 520 },
          CameraSettings: { Id: 'camera-1', PixelSize: 3.76 },
          TelescopeSettings: { Id: 'mount-1', FocalLength: 600, Aperture: 100 },
          FramingAssistantSettings: { CameraWidth: 6248, CameraHeight: 4176 },
          GuiderSettings: {
            GuiderName: 'PHD2_Single',
            PHD2GuiderScale: rig.scale,
            MaxY: 4,
            PHD2HistorySize: HISTORY_SIZE,
          },
        };
        return query.get('active') === 'true' ? profile : [profile];
      },
      '/v2/api/equipment/camera/info': () => ({
        Connected: true,
        XSize: 6248,
        YSize: 4176,
        PixelSize: 3.76,
        BinningModes: [],
        ReadoutModes: [],
      }),
      '/v2/api/equipment/mount/info': () => ({
        Connected: true,
        TrackingEnabled: true,
        AtPark: false,
        Coordinates: { RADegrees: 10.68, Dec: 41.27 },
      }),
      '/v2/api/equipment/guider/info': () => ({
        Connected: true,
        ...GUIDERS[rig.guider],
        State: rig.appState,
        PixelScale: 2,
        RMSError: { RA: rms(0.31), Dec: rms(0.28), Total: rms(0.42) },
      }),
      '/v2/api/equipment/guider/graph': () => {
        rig.graphRequests++;
        return { HistorySize: HISTORY_SIZE, MinY: -4, MaxY: 4, GuideSteps: steps() };
      },
      // Only the PINS build of the Advanced API has this route
      '/v2/api/equipment/guider/graph/clear': () => {
        if (!rig.pins) return undefined;
        rig.clears++;
        if (rig.refuseClear) return new Refusal('Guider not connected', 409);
        rig.clearedAt = lastStep();
        return 'Graph cleared';
      },
      '/v2/api/prepared-image': () => guideCameraPicture(624, 418),
    },
    pluginRoutes: {
      '/api/phd2/all-info': whenPhd2(() => ({
        Connection: { IsConnected: true },
        Status: { AppState: rig.appState },
        StarLostInfo: null,
        EquipmentProfiles: ['Main rig'],
        StarImage: { Available: false },
        StarInfo: null,
      })),
      '/api/phd2/get-current-equipment': whenPhd2({
        CurrentEquipment: { camera: { connected: true }, mount: { connected: true } },
      }),
      '/api/phd2/current-image': () => {
        if (rig.guider !== 'phd2') return undefined;
        const { width, height } = rig.picture;
        const key = `${width}x${height}-${rig.exposure}`;
        if (!pictures.has(key)) pictures.set(key, guideCameraPicture(width, height, rig.exposure));
        return pictures.get(key);
      },
      '/api/phd2/get-lock-position': whenPhd2(() => ({ LockPosition: starPosition(STARS[0]) })),
      '/api/phd2/star-positions': whenPhd2(() => ({
        Secondary: STARS.slice(1).map(starPosition),
      })),
      '/api/phd2/guide/algorithm-ra': whenPins({ GuideAlgorithmRA: 'Hysteresis' }),
      '/api/phd2/guide/algorithm-dec': whenPins({ GuideAlgorithmDEC: 'Resist Switch' }),
      '/api/phd2/get-algo-param-names': whenPins((query) => ({
        ParameterNames: Object.keys(ALGORITHM_PARAMS[query.get('axis')]),
      })),
      '/api/phd2/get-algo-param': whenPins((query) => {
        rig.paramRequests++;
        return { Value: ALGORITHM_PARAMS[query.get('axis')][query.get('name')] };
      }),
      '/api/phd2/get-dec-guide-mode': whenPins({ DecGuideMode: 'Auto' }),
      '/api/phd2/get-max-ra-duration': whenPins({ MaxRaDuration: 2500 }),
      '/api/phd2/get-max-dec-duration': whenPins({ MaxDecDuration: 2500 }),
      '/api/phd2/dark-library/info': whenPins({ Loaded: true }),
      '/api/internal-guider/frame-info': () =>
        rig.guider === 'native'
          ? { response: { frameNumber: 1, width: 800, height: 600, stars: [] } }
          : undefined,
      '/api/internal-guider/image': () =>
        rig.guider === 'native' ? guideCameraPicture(800, 600) : undefined,
      '/api/internal-guider/status': () =>
        rig.guider === 'native'
          ? {
              response: {
                available: true,
                connected: true,
                deviceId: 'InternalGuider',
                deviceName: 'Internal Guider',
                isNative: true,
                reason: null,
                status: { state: 'Stopped', isCalibrated: false },
              },
            }
          : undefined,
    },
  };
}
