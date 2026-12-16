import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick, reactive } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { installBrowserGlobals } from '../../test-helpers/browserEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: apiService } = await import('@/services/apiService');
const { useManualFocusStore, manualFocusSteps } = await import('@/store/manualFocusStore');

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await nextTick();
};

// A focuser that moves `speed` steps per reading and a camera whose loop the test can follow.
function setup(t, { position = 1000, speed = 100, maxStep = 100000 } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const pinia = createPinia();
  setActivePinia(pinia);

  const focuser = { Connected: true, Position: position, IsMoving: false, MaxStep: maxStep };
  let target = position;
  const log = [];
  const toasts = [];
  const store = reactive({
    focuserInfo: { Connected: true, Position: position },
    cameraInfo: { Connected: true, IsExposing: false },
    focuserAfInfo: { autofocus_running: false },
    profileInfo: { FocuserSettings: { AutoFocusStepSize: 40 } },
  });
  const cameraStore = reactive({
    isLooping: false,
    loading: false,
    async abortExposure() {
      log.push('abort');
      store.cameraInfo.IsExposing = false;
      cameraStore.loading = false;
      return true;
    },
  });
  const sequenceStore = reactive({ sequenceRunning: false });
  const imageStore = reactive({ imageData: 'old' });
  pinia._s.set('imageStore', imageStore);
  pinia._s.set('store', store);
  pinia._s.set('cameraStore', cameraStore);
  pinia._s.set('sequenceStore', sequenceStore);
  pinia._s.set('toastStore', { showToast: (toast) => toasts.push(toast) });

  const backend = {
    info() {
      const left = target - focuser.Position;
      focuser.Position += Math.sign(left) * Math.min(Math.abs(left), speed);
      focuser.IsMoving = focuser.Position !== target;
      return { Success: true, Response: { ...focuser } };
    },
    move(to) {
      target = to;
      return { Success: true };
    },
    stop() {
      target = focuser.Position;
      return { Success: true };
    },
  };
  t.mock.method(apiService, 'focusAction', async (action) => {
    if (action === 'info') return backend.info();
    log.push(action);
    return backend.stop();
  });
  t.mock.method(apiService, 'moveFocuser', async (to) => {
    log.push(`move ${to}`);
    return backend.move(to);
  });

  const focus = useManualFocusStore();
  const startPictures = () => {
    log.push('pictures');
    cameraStore.isLooping = true;
    cameraStore.loading = true;
    store.cameraInfo.IsExposing = true;
  };
  focus.attach(startPictures);

  // Lets `ms` pass in steps of the shortest wait
  async function pass(ms) {
    await flush();
    for (let done = 0; done < ms; done += 100) {
      t.mock.timers.tick(100);
      await flush();
    }
  }
  return {
    focus,
    startPictures,
    imageStore,
    store,
    cameraStore,
    sequenceStore,
    focuser,
    backend,
    log,
    toasts,
    pass,
  };
}

async function started(t, options) {
  const env = setup(t, options);
  env.focus.start();
  await env.pass(2000);
  assert.deepEqual(env.log, ['pictures']);
  env.log.length = 0;
  return env;
}

test('the steps are those of the focus page, and never zero', () => {
  assert.deepEqual(manualFocusSteps(40), { small: 20, big: 200 });
  assert.deepEqual(manualFocusSteps(1), { small: 1, big: 5 });
  assert.deepEqual(manualFocusSteps(undefined), { small: 5, big: 50 });
});

test('a move aborts the running picture and the next one waits for the focuser', async (t) => {
  const { focus, log, pass, cameraStore } = await started(t);
  focus.move(500);
  await pass(1000);
  assert.deepEqual(log, ['abort', 'move 1500']);
  assert.equal(focus.moving, true);
  assert.equal(cameraStore.isLooping, false);

  await pass(4000);
  assert.equal(focus.moving, false);
  assert.equal(focus.position, 1500);
  assert.deepEqual(log, ['abort', 'move 1500', 'pictures']);
});

test('a pause between two legs of the backlash compensation is not the end of the move', async (t) => {
  const { focus, log, pass, backend } = await started(t);
  // Overshoots to 1300, stands there for a moment, then comes back to 1200
  const readings = [1100, 1300, 1300, 1300, 1300, 1250, 1200, 1200, 1200, 1200];
  let index = 0;
  backend.info = () => ({
    Success: true,
    Response: {
      Connected: true,
      Position: index === 0 ? (index++, 1000) : readings[Math.min(index++ - 1, 9)],
      IsMoving: false,
    },
  });
  focus.move(200);
  await pass(3000);
  assert.ok(!log.includes('pictures'));
  await pass(3000);
  assert.equal(log.at(-1), 'pictures');
  assert.equal(focus.position, 1200);
});

test('a second tap during the move is ignored', async (t) => {
  const { focus, log, pass } = await started(t);
  focus.move(500);
  await pass(500);
  focus.move(500);
  await pass(5000);
  assert.deepEqual(log, ['abort', 'move 1500', 'pictures']);
});

test('stop halts the focuser, and the pictures go on where it stands', async (t) => {
  const { focus, log, pass, toasts } = await started(t);
  focus.move(5000);
  await pass(1000);
  focus.stop();
  await pass(3000);
  assert.deepEqual(log, ['abort', 'move 6000', 'stop-move', 'pictures']);
  assert.ok(focus.position < 6000);
  assert.equal(toasts.length, 0);
});

test('the target stays between zero and the limit of the focuser', async (t) => {
  const { focus, log, pass } = await started(t, { position: 100, maxStep: 400 });
  focus.move(-200);
  await pass(4000);
  focus.move(5000);
  await pass(6000);
  assert.deepEqual(
    log.filter((entry) => entry.startsWith('move')),
    ['move 0', 'move 400']
  );
});

test('a refused move is reported and ends the pictures', async (t) => {
  const { focus, log, pass, toasts, backend, cameraStore } = await started(t);
  backend.move = () => apiFailure(409, { Error: 'Focuser is busy' });
  focus.move(200);
  await pass(5000);
  assert.deepEqual(log, ['abort', 'move 1200']);
  assert.equal(cameraStore.isLooping, false);
  assert.deepEqual(
    toasts.map((toast) => toast.message),
    ['Focuser is busy']
  );
});

test('a focuser that does not get there is reported instead of waited for', async (t) => {
  const { focus, log, pass, toasts, backend } = await started(t);
  backend.move = () => ({ Success: true });
  focus.move(200);
  await pass(10000);
  assert.equal(focus.moving, false);
  assert.equal(focus.pictureOutdated, true);
  assert.equal(toasts.length, 1);
  assert.ok(!log.includes('pictures'));
});

test('a focuser that stops answering is reported', async (t) => {
  const { focus, pass, toasts, backend } = await started(t);
  focus.move(5000);
  await pass(500);
  backend.info = () => apiFailure(500, { Error: 'gone' });
  await pass(10000);
  assert.equal(focus.moving, false);
  assert.equal(toasts.length, 1);
});

test('the controls go away while an autofocus or the plan runs', async (t) => {
  const { focus, pass, store, cameraStore, sequenceStore } = await started(t);
  store.focuserAfInfo.autofocus_running = true;
  await pass(100);
  assert.equal(focus.active, false);
  assert.equal(focus.available, false);
  assert.equal(cameraStore.isLooping, false);

  store.focuserAfInfo.autofocus_running = false;
  sequenceStore.sequenceRunning = true;
  await pass(100);
  focus.start();
  assert.equal(focus.active, false);
});

test('leaving the page during a move starts no further picture', async (t) => {
  const { focus, log, pass } = await started(t);
  focus.move(500);
  await pass(500);
  focus.detach();
  await pass(6000);
  assert.ok(!log.includes('pictures'));
  assert.equal(focus.active, false);
});

test('turning the phone during a move keeps the controls and goes on with pictures', async (t) => {
  const { focus, log, pass, startPictures } = await started(t);
  focus.move(500);
  await pass(500);
  focus.detach();
  await pass(200);
  focus.attach(startPictures);
  await pass(6000);
  assert.equal(focus.active, true);
  assert.deepEqual(log, ['abort', 'move 1500', 'pictures']);
});

test('closing ends the pictures', async (t) => {
  const { focus, log, pass, cameraStore } = await started(t);
  focus.close();
  await pass(500);
  assert.deepEqual(log, ['abort']);
  assert.equal(cameraStore.isLooping, false);
  assert.equal(focus.active, false);
});

test('a refused camera abort prevents movement and a new exposure', async (t) => {
  const { focus, cameraStore, log, pass, imageStore } = await started(t);
  imageStore.imageData = 'current';
  await nextTick();
  cameraStore.abortExposure = async () => false;
  focus.move(200);
  await pass(3000);
  assert.deepEqual(log, []);
  assert.equal(focus.moving, false);
  assert.equal(focus.pictureOutdated, false);
  assert.equal(cameraStore.isLooping, false);
});

test('disconnecting during abort cancels the queued move', async (t) => {
  const { focus, cameraStore, store, log, pass } = await started(t);
  cameraStore.abortExposure = () => new Promise((resolve) => setTimeout(() => resolve(true), 500));
  focus.move(200);
  await pass(100);
  store.cameraInfo.Connected = false;
  await pass(3000);
  assert.equal(focus.active, false);
  assert.deepEqual(log, []);
});

test('a plan taking over during the position check cancels the move', async (t) => {
  const { focus, sequenceStore, backend, log, pass } = await started(t);
  const info = backend.info;
  backend.info = () => {
    sequenceStore.sequenceRunning = true;
    return info();
  };
  focus.move(200);
  await pass(3000);
  assert.deepEqual(log, ['abort']);
});

test('only a fresh preview after the move ends the waiting', async (t) => {
  const { focus, imageStore, pass } = await started(t);
  assert.equal(focus.pictureOutdated, true);
  imageStore.imageData = 'first';
  await nextTick();
  assert.equal(focus.pictureOutdated, false);
  focus.move(200);
  imageStore.imageData = 'late';
  await pass(3000);
  assert.equal(focus.pictureOutdated, true);
  imageStore.imageData = 'second';
  await nextTick();
  assert.equal(focus.pictureOutdated, false);
});

test('pausing after a move keeps the old preview marked until the next live frame', async (t) => {
  const { focus, cameraStore, store, imageStore, pass } = await started(t);
  assert.equal(focus.previewHfr, null);
  imageStore.imageData = 'first';
  store.lastImageStats = { HFR: 3.4, Stars: 80 };
  await nextTick();
  assert.equal(focus.previewHfr, 3.4);
  focus.move(200);
  await pass(3000);
  cameraStore.isLooping = false;
  await cameraStore.abortExposure();
  assert.equal(focus.pictureOutdated, true);
  assert.equal(focus.previewStats, null);
  assert.equal(focus.previewHfr, null);
  cameraStore.isLooping = true;
  imageStore.imageData = 'fresh';
  await nextTick();
  assert.equal(focus.previewHfr, null, 'the previous statistics do not belong to the new frame');
  store.lastImageStats = { HFR: 2.2, Stars: 105 };
  await nextTick();
  assert.equal(focus.previewHfr, 2.2);
  assert.equal(focus.pictureOutdated, false);
});

test('a refused handover keeps the controls and a successful retry closes them', async (t) => {
  const { focus, cameraStore, log, pass } = await started(t);
  const abort = cameraStore.abortExposure;
  cameraStore.abortExposure = () => new Promise((resolve) => setTimeout(() => resolve(false), 500));
  const result = focus.finish();
  assert.equal(focus.ending, true);
  focus.move(200);
  assert.equal(await focus.finish(), false);
  await pass(600);
  assert.equal(await result, false);
  assert.equal(focus.active, true);
  assert.equal(focus.ending, false);
  assert.deepEqual(log, []);
  cameraStore.abortExposure = abort;
  assert.equal(await focus.finish(), true);
  assert.equal(focus.active, false);
});
