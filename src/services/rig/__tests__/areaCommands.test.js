// The commands of the cameras, the pictures, the profile, NINA itself, the flats and the guider:
// what the rig gets, what the callers get back, and the states around a capture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, settle } from '../../../test-helpers/fakeRig.js';
import {
  checkCommands,
  failed,
  JOB,
  job,
  noAnswer,
  settings,
  setup,
  started,
  store,
  watch,
} from './commandRig.js';

const { default: apiService } = await import('@/services/apiService');
const { default: liveState } = await import('../liveState.js');
const { toProfileValue } = await import('../areaCommands.js');
const { useCameraStore } = await import('@/store/cameraStore');
const { useImagetStore } = await import('@/store/imageStore');
const { useSequenceStore } = await import('@/store/sequenceStore');

const SESSION = 'b1f0c2d4e6a8';
const PICTURE = `${SESSION}-p1`;
const TRAVEL = '00000002-0000-0000-0000-000000000000';
const DEFAULT = '00000001-0000-0000-0000-000000000000';
const answerOf = (name) => fixture(`commands/${name}.json`).answer;
const ok = (data) => ({ status: 200, data });
const refusal = (name) => {
  const { status, ...data } = fixture(`errors/${name}.json`);
  return { status: status ?? 409, data: data.body ?? data };
};

store.cameraInfo = { Connected: true, CanSetGain: true };
store.profileInfo = { TelescopeSettings: { FocalLength: 480 } };

const RUN = fixture('commands/flats.start.json').body;
delete RUN.requestId;

const capture = (...more) => apiService.startCapture(5, 100, ...more);
const COMMANDS = [
  ['camera.capture', () => capture(true, false, true, 'NGC 7000', true)],
  ['camera.cool', () => apiService.startCameraCooling(-10, 10)],
  ['camera.warm', () => apiService.startStoppWarming(false, 10)],
  ['camera.stopTemperatureChange', () => apiService.stopCameraCooling()],
  ['camera.stopTemperatureChange', () => apiService.stopCameraWarming()],
  ['camera.stopTemperatureChange', () => apiService.startStoppWarming(true)],
  ['camera.dewHeater', () => apiService.startStoppDewheater(true)],
  ['camera.binning', () => apiService.cameraAction('set-binning?binning=2x2')],
  ['camera.usbLimit', () => apiService.setCamerUsbLimit(50)],
  [
    'camera.usbLimit',
    () => apiService.cameraAction('set-setting?settingName=USBLimit&newValue=50'),
  ],
  ['camera.readoutMode', () => apiService.setReadoutMode(1)],
  ['camera.readoutModeForImages', () => apiService.setReadoutModeType('image', 1)],
  ['camera.readoutModeForSnapshots', () => apiService.setReadoutModeType('snapshot', 1)],
  ['flatdevice.open', () => apiService.flatdeviceSetCover(false)],
  ['flatdevice.close', () => apiService.flatdeviceSetCover(true)],
  ['flatdevice.light', () => apiService.flatdeviceSetLight(true)],
  ['flatdevice.brightness', () => apiService.flatdeviceSetBrightness('120')],
  ['flatdevice.setSetting', () => apiService.flatdeviceSetHeater(2)],
  ['flats.start', () => apiService.flatMultiMode(RUN)],
  ['flats.stop', () => apiService.flatMultiStop()],
  ['flats.trainedSettings', () => apiService.getTrainedFlatSettings()],
  ['flats.addTrainedSetting', () => apiService.addTrainedFlatSetting()],
  [
    'flats.trainedSetting',
    () => apiService.updateTrainedFlatSetting(0, 1, '2x2', '100', 10, 80, 1.5),
  ],
  ['flats.removeTrainedSetting', () => apiService.removeTrainedFlatSetting(0)],
  ['guider.start', () => apiService.guiderStart(false), 'guider.start'],
  ['guider.stop', () => apiService.guiderAction('stop')],
  ['guider.graph', () => apiService.guiderAction('graph')],
  ['profile.value', () => apiService.profileChangeValue('TelescopeSettings-FocalLength', '530')],
  ['profile.switch', () => apiService.profileSwitch(TRAVEL), 'profile.switch'],
  ['profile.add', () => apiService.profileAdd()],
  ['profile.clone', () => apiService.profileClone(DEFAULT)],
  ['profile.remove', () => apiService.profileRemove(TRAVEL)],
  ['profile.list', () => apiService.profileAction('show')],
  ['profile.horizon', () => apiService.profileAction('horizon')],
  ['application.info', () => apiService.fetchNinaTime()],
  ['application.info', () => apiService.fetchApplicationStart()],
];

test('every command has the address, the method and the body of the contract', (t) =>
  checkCommands(t, COMMANDS));

test('the callers get what the old way gives them', async (t) => {
  const answers = {};
  const rig = setup(t, { onRequest: ({ path }) => ok(answers[path.replace('/api/v3/', '')]) });
  const responseOf = async (request) => (await request).Response;
  answers['profile/list'] = answerOf('profile.list');
  assert.equal((await responseOf(apiService.profileAction('show')))[1].Name, 'Travel');
  answers.profile = { Id: 'x' };
  assert.deepEqual(await responseOf(apiService.profileAction('show?active=true')), { Id: 'x' });
  answers['profile/add'] = answerOf('profile.add');
  assert.equal(await responseOf(apiService.profileAdd()), answers['profile/add'].id);
  answers['profile/value'] = answerOf('profile.value');
  const change = apiService.profileChangeValue('TelescopeSettings-FocalLength', 530);
  assert.equal(await responseOf(change), 530);
  answers.application = answerOf('application.info');
  assert.equal(await responseOf(apiService.fetchNinaTime()), '2026-12-25T21:30:00Z');
  answers['flats/trained-settings'] = answerOf('flats.trainedSettings');
  assert.equal((await responseOf(apiService.getTrainedFlatSettings()))[0].Brightness, 80);
  answers['flatdevice/settings'] = answerOf('flatdevice.settings');
  assert.equal(await responseOf(apiService.flatdeviceGetHeater()), 1);
  assert.equal(await responseOf(apiService.flatdeviceGetOpenPosition()), 180);
  assert.equal(await responseOf(apiService.flatdeviceGetClosedPosition()), 5);
  assert.equal(await responseOf(apiService.flatdeviceGetCurrentPosition()), 5);
  answers['flatdevice/settings'] = {};
  assert.equal((await apiService.flatdeviceGetHeater()).StatusCode, 501);
  answers['camera/settings'] = answerOf('camera.settings');
  answers.state = { topics: { camera: { USBLimit: 40 } } };
  assert.deepEqual(await responseOf(apiService.cameraAction('get-settings')), {
    USBLimit: 40,
    ...answers['camera/settings'],
  });
  answers['guider/history'] = answerOf('guider.history');
  const history = await responseOf(apiService.guiderHistory(0));
  assert.equal(history.Session, SESSION);
  assert.equal(history.Steps[0].Id, 1);
  assert.equal('id' in history.Steps[0], false);
  assert.deepEqual(rig.old, []);
});

test('a value of the profile gets the type the setting has', () => {
  assert.equal(toProfileValue('true', false), true);
  assert.equal(toProfileValue('False', true), false);
  assert.equal(toProfileValue('530', 480), 530);
  assert.equal(toProfileValue('0.8', 'NaN'), 0.8);
  assert.equal(toProfileValue('', 480), null);
  assert.equal(toProfileValue(null, 480), null);
  assert.equal(toProfileValue('530', 'Refractor'), '530');
  assert.equal(toProfileValue(2, 'CONTRASTDETECTION'), 2);
  assert.equal(toProfileValue(null, 'text'), '');
  // Not in the profile the app has
  assert.equal(toProfileValue('100', undefined), 100);
  assert.equal(toProfileValue('100', null), 100);
  assert.equal(toProfileValue('abc', null), 'abc');
  assert.equal(toProfileValue('', null), '');
  // Typed with a comma, and what is no number is left to the plugin to refuse
  assert.equal(toProfileValue('1,5', 480), 1.5);
  assert.equal(toProfileValue('abc', 480), 'abc');
  assert.equal(toProfileValue('NaN', 480), null);
});

test('sky flats have no darks', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  await apiService.flatMultiMode({ ...RUN, mode: 'SkyFlat' });
  assert.equal(rig.requests[0].body.darkCount, 0);
});

test('a refusal of the cameras, the profile and the flats says why', async (t) => {
  let answer;
  const rig = setup(t, { onRequest: () => answer });
  for (const [error, send] of [
    ['profile.busy', () => apiService.profileSwitch(TRAVEL)],
    ['profile.isActive', () => apiService.profileRemove(DEFAULT)],
    ['flats.busy', () => apiService.flatMultiMode(RUN)],
    ['guider.isGuiding', () => apiService.guiderStart(false)],
    ['camera.outOfRange', () => apiService.setCamerUsbLimit(5000)],
  ]) {
    answer = refusal(error);
    const result = await send();
    assert.equal(result.Success, false, error);
    assert.equal(result.ErrorCode, error);
    assert.ok(result.Error.length > 5, error);
    assert.equal(rig.requests.splice(0).length, 1, error);
  }
  assert.deepEqual(rig.old, []);
});

// --- Captures ------------------------------------------------------------------

const capturing = (more) => job('camera.capture', 'running', more);
const withPicture = { progress: { image: PICTURE } };

test('without a gain, or with a camera that takes none, the one set in NINA is used', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  t.after(() => (store.cameraInfo = { Connected: true, CanSetGain: true }));
  for (const [gain, CanSetGain, sent] of [
    [100, true, 100],
    ['0', true, 0],
    [-1, true, undefined],
    [null, true, undefined],
    ['', true, undefined],
    [100, false, undefined],
    [100, undefined, 100],
  ]) {
    store.cameraInfo = { Connected: true, CanSetGain };
    await apiService.startCapture(5, gain);
    assert.equal(rig.requests.pop().body.gain, sent, `${gain} ${CanSetGain}`);
  }
});

test('the result: in progress, then the solution, or why there is none', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const result = () => apiService.getImageData();
  await capture(true);
  assert.equal((await result()).Response, 'Capture already in progress');
  rig.jobs(capturing(withPicture));
  assert.equal((await result()).Response, 'Capture already in progress');
  const { progress, ...solved } = fixture('topics/jobs.capture.succeeded.json')[0];
  rig.jobs({ ...solved, id: JOB });
  const { Success, Response } = await result();
  assert.equal(Success, true);
  assert.equal(Response.PlateSolveResult.Success, true);
  rig.jobs(failed('camera.capture', 'camera.failed', 'the cable'));
  assert.match((await result()).Error, /^Capture failed: /);
  rig.jobs(job('camera.capture', 'canceled'));
  assert.equal((await result()).Error, 'Capture failed: cancelled');
  assert.equal(progress, undefined);
});

test('the topic no longer has the capture: the rig is asked for it', async (t) => {
  const rig = setup(t);
  assert.equal((await apiService.getImageData()).StatusCode, 409);
  rig.onRequest = () => started;
  await capture(true);
  await rig.wait(11000);
  rig.requests.length = 0;
  rig.onRequest = () => ok(job('camera.capture', 'succeeded', { result: { image: PICTURE } }));
  assert.deepEqual((await apiService.getImageData()).Response, {});
  assert.deepEqual(rig.paths(), [`GET /api/v3/jobs/${JOB}`]);
});

test('a loop goes on when the picture before is saved, not while it is exposed', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  rig.jobs(capturing(withPicture));
  const next = watch(capture());
  await settle();
  assert.deepEqual(rig.requests, []);
  // Even if saving it failed
  rig.jobs(failed('camera.capture', 'images.saveFailed'));
  await settle();
  assert.equal(next.value.Success, true);
  assert.equal(rig.requests.length, 1);

  // Somebody else is exposing: that is for the rig to refuse.
  rig.jobs(capturing());
  rig.onRequest = () => refusal('camera.busy');
  assert.equal((await capture()).ErrorCode, 'camera.busy');
});

test('aborted while the loop waits for the picture before: nothing is sent any more', async (t) => {
  const rig = setup(t, { onRequest: () => ok({}) });
  rig.jobs(capturing(withPicture));
  const next = watch(capture());
  await settle();
  await apiService.cameraAction('abort-exposure');
  rig.jobs(job('camera.capture', 'canceled'));
  await settle();
  assert.equal(next.value.StatusCode, 499);
  assert.deepEqual(rig.paths(), ['POST /api/v3/camera/abort-exposure']);
  assert.deepEqual(rig.shown, []);
});

test('another rig is chosen while the loop waits: it gets nothing', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  rig.jobs(capturing(withPicture));
  const next = watch(capture());
  await settle();
  settings.connection.ip += 'x';
  liveState.forget();
  await rig.wait(5000);
  assert.equal(next.value?.StatusCode, 499);
  assert.deepEqual(
    rig.requests.filter(({ method }) => method === 'POST'),
    []
  );
});

test('aborting ends the capture of the app only, without one every exposure', async (t) => {
  const rig = setup(t, { onRequest: () => ok({}) });
  const abort = () => apiService.cameraAction('abort-exposure');
  await abort();
  assert.equal(rig.requests.pop().body.others, true);
  rig.jobs(capturing());
  await abort();
  assert.equal(rig.requests.pop().body.others, false);
  // It had ended meanwhile, and a sequence is exposing: that is not what the user saw.
  rig.onRequest = () => refusal('camera.exposureOfOthers');
  assert.equal((await abort()).Success, true);
  assert.equal(rig.requests.length, 1);
  rig.jobs();
  assert.equal((await abort()).Success, false);
});

test('aborted before the capture was answered: it does not begin after all', async (t) => {
  let answerCapture;
  const rig = setup(t, {
    onRequest: ({ path }) =>
      path.endsWith('/capture')
        ? new Promise((resolve) => (answerCapture = () => resolve(started)))
        : ok({}),
  });
  const taken = watch(capture());
  await settle();
  // The abort overtakes it: nothing exposes yet.
  assert.equal((await apiService.cameraAction('abort-exposure')).Success, true);
  assert.equal(rig.requests.at(-1).body.others, false);
  answerCapture();
  await settle();
  assert.equal(rig.paths().at(-1), `DELETE /api/v3/jobs/${JOB}`);
  assert.equal(taken.value.StatusCode, 499);
  assert.deepEqual(rig.shown, []);
});

test('aborted, and the answer to the capture is lost: it is canceled when it shows up', async (t) => {
  let loseAnswer;
  const rig = setup(t, {
    onRequest: ({ path }) =>
      path.endsWith('/capture')
        ? new Promise((_, reject) => (loseAnswer = () => reject(noAnswer())))
        : ok({}),
  });
  const taken = watch(capture());
  await settle();
  await apiService.cameraAction('abort-exposure');
  loseAnswer();
  await settle();
  rig.jobs(capturing());
  await settle();
  assert.equal(rig.paths().at(-1), `DELETE /api/v3/jobs/${JOB}`);
  assert.equal(taken.value.Success, false);
});

test('a loop ends with the press on abort, also if the picture arrives before the answer', async (t) => {
  let answerAbort;
  const rig = setup(t, {
    onRequest: ({ path }) => {
      if (path.endsWith('/capture')) return started;
      if (!path.endsWith('/abort-exposure')) return ok({});
      return new Promise((resolve) => (answerAbort = () => resolve(ok({}))));
    },
  });
  const camera = useCameraStore();
  const images = useImagetStore();
  store.profileInfo = { SnapShotControlSettings: { Save: false } };
  images.imageData = null;
  camera.isLooping = true;
  camera.capturePhoto(apiService, 1, 0);
  await settle();
  rig.jobs(capturing(withPicture));
  images.isImageFetching = true;
  await rig.wait(500);
  const aborted = camera.abortExposure(apiService);
  await settle();
  images.imageData = 'blob:new';
  images.isImageFetching = false;
  rig.jobs(job('camera.capture', 'succeeded', { result: { image: PICTURE } }));
  await rig.wait(3000);
  answerAbort();
  await aborted;
  await rig.wait(3000);
  assert.equal(rig.paths().filter((path) => path.endsWith('/capture')).length, 1);
  assert.equal(camera.isLooping, false);
});

test('a picture that could not be saved and a cooling that failed are told', async (t) => {
  const rig = setup(t);
  rig.jobs(job('camera.cool'));
  rig.jobs(failed('camera.cool', 'camera.timeout'));
  const save = { state: 'failed', error: { code: 'images.diskFull', message: 'No space left' } };
  rig.jobs({
    ...job('camera.capture', 'succeeded', { result: { image: PICTURE, save } }),
    id: 'x',
  });
  await settle();
  assert.equal(rig.shown.length, 2);
  assert.deepEqual(
    rig.shown.map(({ title }) => title),
    ['Cooling failed', 'The picture could not be saved']
  );
  assert.equal(rig.shown[1].message, 'No space left');
});

test('an image was deleted, then the list was lost: the pictures of the places are forgotten', async (t) => {
  const image = (number) => ({
    number,
    Date: `2026-12-25T21:0${number}:00Z`,
    Filename: `${number}.fits`,
    ImageType: 'LIGHT',
  });
  let images = [image(1), image(2), image(3)];
  const rig = setup(t, {
    onRequest: ({ path }) =>
      ok(path.endsWith('/thumbnail') ? new Blob([path.split('/').at(-2)]) : { images }),
  });
  const imageStore = useImagetStore();
  const blobs = [];
  t.mock.method(URL, 'createObjectURL', (blob) => `blob:${blobs.push(blob) - 1}`);
  t.mock.method(URL, 'revokeObjectURL', () => {});
  const thumbnailOf = async (place) => {
    const url = await imageStore.getCachedThumbnail(place, 'LIGHT');
    return blobs[Number(url.slice('blob:'.length))].text();
  };
  const show = (revision) => {
    const topic = { count: 3, last: image(3), revision };
    liveState.replace({ session: rig.session, topics: { jobs: [], images: topic } });
  };
  store.imageHistoryInfo = null;
  show(0);
  await settle();
  assert.equal(await thumbnailOf(1), `${rig.session}-2`);
  useSequenceStore().setImageTargetName(1, 'M 42');

  // Deleted: it keeps its place, so nothing has to be loaded again.
  images = [image(2), image(3)];
  show(1);
  await settle();
  const places = imageStore.historyPlaces;
  assert.equal(store.imageHistoryInfo.length, 3);
  assert.equal(await thumbnailOf(1), `${rig.session}-2`);
  assert.equal(imageStore.historyPlaces, places);

  store.imageHistoryInfo = null;
  show(1);
  await settle();
  assert.equal(store.imageHistoryInfo.length, 2);
  assert.equal(imageStore.historyPlaces, places + 1);
  assert.equal(await thumbnailOf(1), `${rig.session}-3`);
  assert.equal(useSequenceStore().getImageTargetName(1), '');
  // A thumbnail that arrives after the places have changed is not kept.
  imageStore.clearThumbnailCache();
  const late = imageStore.getCachedThumbnail(0, 'LIGHT');
  imageStore.forgetHistoryPictures();
  assert.equal(await late, null);
});

test('the answer to a capture is lost: it is not taken twice', async (t) => {
  const rig = setup(t, {
    onRequest: () => {
      throw noAnswer();
    },
  });
  const result = await capture();
  assert.equal(result.Success, false);
  assert.equal(rig.requests.length, 1);
  await rig.wait(20000);
  assert.equal(rig.requests.length, 1);
});

test('the app is opened again during a capture: the statistics are there when it ends', async (t) => {
  const rig = setup(t, {
    onRequest: ({ path }) =>
      ok(path.endsWith('/statistics') ? answerOf('images.statistics') : { images: [] }),
  });
  rig.read([capturing()]);
  assert.equal((await apiService.getCaptureStatisticsFull()).Success, false);
  rig.jobs(capturing(withPicture));
  const early = await apiService.getCaptureStatisticsFull();
  assert.equal(early.Response.Width, 64);
  assert.equal('Stars' in early.Response, false);
  const stars = { state: 'succeeded', result: { count: 80, hfr: 2.5, hfrStDev: 0.3 } };
  rig.jobs(job('camera.capture', 'succeeded', { result: { image: PICTURE, stars } }));
  const { Stars, HFR, HFRStDev } = (await apiService.getCaptureStatisticsFull()).Response;
  assert.deepEqual([Stars, HFR, HFRStDev], [80, 2.5, 0.3]);
});

// --- Pictures ------------------------------------------------------------------

test('without the ninaAPI nobody else is asked for a picture v3 does not know', async (t) => {
  const { imageHistoryInfo } = store;
  t.after(() => Object.assign(store, { worksWithoutNinaApi: false, imageHistoryInfo }));
  const rig = setup(t, { topics: { images: { count: 0 } } });
  store.imageHistoryInfo = [];
  await apiService.solvePreparedImage();
  assert.equal(rig.old.length, 1);
  rig.requests.length = 0;
  store.worksWithoutNinaApi = true;
  const { Success, StatusCode } = await apiService.solvePreparedImage();
  assert.deepEqual([Success, StatusCode], [false, 404]);
  assert.deepEqual([rig.old.length, rig.requests.length], [1, 0]);
});

const PREPARED = { count: 0, revision: 0, prepared: { id: PICTURE, date: '2026-12-25T21:30:15Z' } };

test('the picture NINA shows: its address, its size, and an error in place of it', async (t) => {
  store.profileInfo = { FramingAssistantSettings: { CameraWidth: 4000, CameraHeight: 3000 } };
  let answer = ok(new Blob(['x']));
  const urls = [];
  const rig = setup(t, { topics: { images: PREPARED }, onRequest: () => answer });
  const { rawHttp } = await import('@/services/api/core');
  const { request } = rawHttp;
  t.mock.method(rawHttp, 'request', (config) => {
    urls.push([config.url, config.params]);
    return request.call(rawHttp, config);
  });
  urls.length = 0;
  const { status, data } = await apiService.getImagePrepared(80, true, 0.5);
  assert.equal(status, 200);
  assert.ok(data instanceof Blob);
  assert.match(urls[0][0], new RegExp(`/api/v3/images/${PICTURE}`));
  assert.deepEqual([urls[0][1].quality, urls[0][1].maxDimension], [80, 2000]);
  answer = { status: 404, data: new Blob([JSON.stringify(refusal('images.notFound').data)]) };
  const gone = await apiService.getImagePrepared(80);
  assert.equal(gone.status, 404);
  assert.equal(gone.data.ErrorCode, 'images.notFound');
  assert.deepEqual(rig.old, []);
});

test('no picture since the plugin was started: the old way knows it', async (t) => {
  const rig = setup(t, { topics: { images: { count: 0, revision: 0 } } });
  rig.requests.length = 0;
  await apiService.getPreparedImageStatistics();
  assert.deepEqual([rig.old.length, rig.requests.length], [1, 0]);
});

test('images of the list go by their id, also within a type', async (t) => {
  const rig = setup(t, { onRequest: () => ok({}) });
  t.after(() => (store.imageHistoryInfo = null));
  const entry = (number, ImageType) => ({ Id: `${SESSION}-${number}`, ImageType, fromV3: true });
  store.imageHistoryInfo = [entry(7, 'DARK'), entry(8, 'LIGHT'), entry(9, 'LIGHT')];
  await apiService.deleteHistoryImage(`${SESSION}-8`, 'a.fits');
  assert.deepEqual(rig.paths(), [`DELETE /api/v3/images/${SESSION}-8`]);
  await apiService.getSequenceThumbnail(1, 'LIGHT');
  assert.match(rig.requests.pop().path, new RegExp(`${SESSION}-9/thumbnail$`));
  await apiService.getSequenceImage(0, 80);
  assert.match(rig.requests.pop().path, new RegExp(`${SESSION}-7$`));
  // Read by the old way: its places are those of the old list.
  store.imageHistoryInfo = [{ Id: 'i1', ImageType: 'LIGHT' }];
  rig.requests.length = 0;
  await apiService.getSequenceThumbnail(0);
  assert.deepEqual([rig.old.length, rig.requests.length], [1, 0]);
});

// --- Event history ---------------------------------------------------------------

test('of the event history only what is new is read, all of it after a restart', async (t) => {
  let session = 's1';
  let events = [1, 2];
  const asked = [];
  const rig = setup(t, {
    onRequest: () => {
      const { after } = asked.at(-1);
      return ok({
        session,
        events: events.filter((id) => id > after).map((id) => ({ id, Event: `E${id}` })),
      });
    },
  });
  const { rawHttp } = await import('@/services/api/core');
  const { request } = rawHttp;
  t.mock.method(rawHttp, 'request', (config) => {
    asked.push({ after: Number(new URL(config.url).searchParams.get('after') ?? 0) });
    return request.call(rawHttp, config);
  });
  const read = async () => (await apiService.getEventHistory()).Response.map(({ Event }) => Event);
  assert.deepEqual(await read(), ['E1', 'E2']);
  events = [1, 2, 3];
  assert.deepEqual(await read(), ['E1', 'E2', 'E3']);
  // Asked for twice at once: one request
  const count = asked.length;
  await Promise.all([read(), read()]);
  assert.equal(asked.length, count + 1);
  // The plugin was restarted and has more events than before.
  session = 's2';
  events = [1, 2, 3, 4];
  assert.deepEqual(await read(), ['E1', 'E2', 'E3', 'E4']);
  assert.deepEqual(asked.at(-1), { after: 0 });
  settings.connection.ip += 'x';
  rig.read([]);
  events = [1];
  assert.deepEqual(await read(), ['E1']);
});
