import test from 'node:test';
import assert from 'node:assert/strict';
import { dropWaiting, limitLongRequest, MAX_LONG_REQUESTS } from '../longRequests.js';

const NINA = 'http://rig:5000/api/nina';
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** Sends requests through the limiter; they answer when they are finished by hand. */
function network(t) {
  const sent = [];
  const get = (path, config = {}) => {
    const request = { path, result: null };
    const adapter = () => {
      sent.push(path);
      return new Promise((resolve, reject) => Object.assign(request, { resolve, reject }));
    };
    const limited = limitLongRequest({ url: `${NINA}${path}`, ...config, adapter });
    request.promise = limited.adapter(limited).then(
      () => (request.result = 'done'),
      (error) => (request.result = error.code ?? error.message)
    );
    return request;
  };
  const all = [];
  const track = (...args) => {
    all.push(get(...args));
    return all.at(-1);
  };
  t.after(async () => {
    while (all.some(({ result }) => result === null)) {
      all.forEach((request) => request.resolve?.());
      await settle();
    }
  });
  return { sent, get: track };
}
const connect = (device) => `/equipment/${device}/connect`;

test('three long requests at most, the others in their order', async (t) => {
  const { sent, get } = network(t);
  const devices = ['camera', 'focuser', 'rotator', 'dome', 'weather'].map(connect);
  const [first, second] = devices.map((path) => get(path));
  assert.equal(MAX_LONG_REQUESTS, 3);
  assert.deepEqual(sent, devices.slice(0, 3));
  first.resolve();
  await settle();
  assert.deepEqual(sent, devices.slice(0, 4));
  second.reject(new Error('refused'));
  await settle();
  assert.deepEqual(sent, devices);
  assert.equal(second.result, 'refused');
});

test('what moves or switches hardware never waits', async (t) => {
  const { sent, get } = network(t);
  const [first] = ['camera', 'focuser', 'rotator'].map((device) => get(connect(device)));
  const weather = get(connect('weather'));
  const wait = { params: { waitForResult: true } };
  const moves = [
    ['/equipment/mount/slew', wait],
    ['/framing/slew?waitForResult=true'],
    ['/equipment/dome/slew?waitToFinish=true&azimuth=1'],
    ['/equipment/guider/start?calibrate=true'],
    ...['rotator', 'focuser', 'filterwheel', 'flatdevice', 'switch'].map((device) => [
      `/equipment/${device}/any`,
      { timeout: 60000 },
    ]),
    // Else its stop would overtake it.
    ['/api/v3/sequence/start', { timeout: 60000 }],
    ['/api/v3/sequence/load', { timeout: 60000 }],
  ];
  const requests = moves.map((args) => get(...args));
  assert.deepEqual(
    sent.slice(3),
    moves.map(([path]) => path)
  );
  // They count: the others go on waiting until there is room again.
  first.resolve();
  requests.slice(1).forEach((request) => request.resolve());
  await settle();
  assert.equal(weather.result, null);
  assert.equal(sent.includes(connect('weather')), false);
  requests[0].resolve();
  await settle();
  assert.equal(sent.at(-1), connect('weather'));
});

test('short requests and stops never wait, and a stop takes back what waits for its device', async (t) => {
  const { sent, get } = network(t);
  ['focuser', 'rotator', 'weather'].forEach((device) => get(connect(device)));
  const capture = get('/equipment/camera/capture', { params: { waitForResult: true } });
  const mount = get(connect('mount'));
  const dome = get(connect('dome'));
  get('/equipment/camera/info');
  get('/equipment/camera/capture', { params: { getResult: true } });
  get('/equipment/camera/abort-exposure');
  get('/equipment/mount/cancel-connect');
  await settle();
  assert.deepEqual(sent.slice(3), [
    '/equipment/camera/info',
    '/equipment/camera/capture',
    '/equipment/camera/abort-exposure',
    '/equipment/mount/cancel-connect',
  ]);
  assert.deepEqual(
    [capture.result, mount.result, dome.result],
    ['ERR_CANCELED', 'ERR_CANCELED', null]
  );
  dropWaiting('dome');
  await settle();
  assert.equal(dome.result, 'ERR_CANCELED');
});

test('a stop of the guider takes back the choice of a star, and nothing else of it', async (t) => {
  const { sent, get } = network(t);
  for (const stop of [
    '/internal-guider/stop',
    '/internal-guider/stop-guiding',
    '/equipment/guider/stop',
  ]) {
    ['focuser', 'rotator', 'weather'].forEach((device) => get(connect(device)));
    const star = get('/internal-guider/select-star', { timeout: 75000 });
    const log = get('/internal-guider/logs/today', { timeout: 120000 });
    assert.equal(sent.includes(star.path), false);
    get(stop);
    await settle();
    assert.deepEqual([star.result, log.result], ['ERR_CANCELED', null]);
  }
});

test('an aborted request leaves the queue', async (t) => {
  const { sent, get } = network(t);
  const [first] = ['camera', 'focuser', 'rotator'].map((device) => get(connect(device)));
  const controller = new AbortController();
  const aborted = get(connect('dome'), { signal: controller.signal });
  get(connect('weather'));
  controller.abort();
  await settle();
  assert.equal(aborted.result, 'ERR_CANCELED');
  first.resolve();
  await settle();
  assert.deepEqual(sent.slice(3), [connect('weather')]);
});

test('what counts as long', (t) => {
  const isLong = (path, config = {}) =>
    'adapter' in limitLongRequest({ url: `${NINA}${path}`, ...config });
  const long = [
    ['/equipment/camera/connect?to=Simulator'],
    ['/equipment/guidecamera/capture', { timeout: 125000 }],
    ['/equipment/camera/capture', { params: { solve: true, waitForResult: true } }],
    ['/equipment/dome/slew?waitToFinish=true&azimuth=1'],
    ['/equipment/guider/start'],
    ['/prepared-image/solve'],
    ['/image/3/solve'],
    ['/fits/analyze', { timeout: 120000 }],
  ];
  const short = [
    ['/equipment/camera/capture', { params: { duration: 5 } }],
    ['/equipment/camera/info', { timeout: 10000 }],
    ['/equipment/guider/stop', { timeout: 120000 }],
    ['/equipment/mount/cancel-connect'],
    ['/image/3'],
  ];
  for (const args of long) assert.ok(isLong(...args), args[0]);
  for (const args of short) assert.ok(!isLong(...args), args[0]);
  t.diagnostic(`${long.length + short.length} addresses`);
});
