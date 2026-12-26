// The way to the ninaAPI: through the plugin only (CONTRACT.md, "The ninaAPI"), or as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, fixture, loadComponent, openApp, stores } from './realApp.js';
import apiService from '@/services/apiService';
import { getUrls } from '@/services/api/core';
import { ASK_AGAIN_MS } from '../rigConnections.js';

const { watch } = await import('vue');

const TppaPage = await loadComponent('@/components/tppa/TppaPage.vue');
const SECOND = 1000;
const events = [{ Event: 'MOUNT-CONNECTED', Time: '2026-12-25T20:00:00' }];
const addNina = (host = 'a') => addRig(host, { events });
const switchTo = (host) => {
  stores.settings.resetSetupWizard();
  stores.settings.setActiveConnection(host, 5000, { allowReload: false });
};
const pathsOf = (app) => ['events', 'tppa'].map((topic) => app.connection(topic)?.path);
const OLD = ['/v2/socket', '/v2/tppa'];
// A plugin that has v3 but fails to read its state: the only case that still takes the way through the
// plugin to the ninaAPI. TPPA_TOPIC lets it deliver the alignment too.
const FORWARDED = ['/ws/nina/socket', '/ws/nina/tppa'];
const giveUpV3 = (rig) => {
  rig.v3.fails = { state: 500 };
  rig.refuses = ['v3'];
};
const bringBackV3 = (rig) => {
  rig.v3.fails = {};
  rig.refuses = [];
};
/** Values only the ninaAPI has */
const nameTheOldMount = (rig) => {
  const info = { Connected: true, Name: 'over the ninaAPI' };
  const answer = { Success: true, StatusCode: 200, Response: info };
  rig.answers['/v2/api/equipment/mount/info'] = () => answer;
};
/** What went to the ninaAPI, whichever way */
const askedNina = (rig) => rig.requests.filter((entry) => entry.includes('/v2/'));
const oldSockets = (app) => app.openConnections().filter((entry) => !/^(v3|mount) /.test(entry));

async function open(t, rig, mode = 'v3') {
  // The page asks for the alignment.
  rig.v3.topics.tppa ??= fixture('topics/tppa.idle.json');
  const app = await openApp(t, rig, { mode });
  await app.wait(5 * SECOND);
  await app.show(TppaPage);
  await app.settle();
  return app;
}

for (const [name, pins] of [
  ['NINA', false],
  ['PINS', true],
]) {
  test(`${name} without the ninaAPI: everything works, and nobody asks for it`, async (t) => {
    const rig = addRig('a', { pins, events });
    rig.noNinaApi = { status: 503, data: { code: 'ninaApi.notRunning', message: 'nobody' } };
    rig.answers['/api/get-api-port'] = () => -1;
    const app = await open(t, rig);
    const { api } = stores;
    const check = () => {
      assert.equal(api.isBackendReachable, true);
      assert.equal(api.connectionIssue, null);
      assert.deepEqual([api.isWebSocketConnected, api.isApiConnected], [true, true]);
      assert.deepEqual([api.isPINS, api.currentPinsVersion], [pins, pins ? '3.3.0.1073' : null]);
      assert.equal(api.isMountConnected, true);
      assert.equal(api.mountInfo.Name, rig.v3.topics.mount.Name);
      assert.deepEqual([askedNina(rig), oldSockets(app)], [[], []]);
    };
    check();
    await app.background();
    await app.wait(60 * SECOND);
    await app.foreground();
    await app.wait(20 * SECOND);
    check();
    // A dead socket for as long as the state can be read
    rig.refuses = ['v3'];
    app.connection('v3').drop();
    app.takeLog();
    await app.wait(30 * SECOND);
    check();
    assert.ok(!app.takeLog().includes('reachable=false'));
    rig.refuses = [];
    await app.wait(20 * SECOND);
    // The rig restarts
    rig.state = 'refusing';
    await app.wait(20 * SECOND);
    assert.equal(api.isBackendReachable, false);
    rig.v3.restart();
    rig.state = 'up';
    await app.wait(20 * SECOND);
    check();
  });
}

test('without the ninaAPI, and v3 cannot be read: it is told, and over once it can', async (t) => {
  const rig = addNina();
  rig.noNinaApi = { status: 503, data: { code: 'ninaApi.notRunning', message: 'nobody' } };
  rig.answers['/api/get-api-port'] = () => -1;
  const app = await open(t, rig);
  giveUpV3(rig);
  app.connection('v3').drop();
  await app.wait(20 * SECOND);
  assert.equal(stores.api.isBackendReachable, false);
  assert.equal(stores.api.connectionIssue.type, 'api');
  bringBackV3(rig);
  await app.wait(30 * SECOND);
  assert.equal(stores.api.isBackendReachable, true);
  assert.equal(stores.api.connectionIssue, null);
});

test('v3 gives up while the ninaAPI is there: the way through the plugin, and back', async (t) => {
  const rig = addNina();
  nameTheOldMount(rig);
  const app = await open(t, rig);
  assert.equal(getUrls().BASE_URL, 'http://a:5000/api/nina');
  for (let round = 0; round < 2; round++) {
    giveUpV3(rig);
    app.connection('v3').drop();
    await app.wait(20 * SECOND);
    assert.equal(stores.api.isBackendReachable, true);
    assert.equal(stores.api.worksWithoutNinaApi, false);
    assert.deepEqual(pathsOf(app), FORWARDED);
    assert.deepEqual(
      app.openConnections().filter((entry) => /events|tppa/.test(entry)),
      ['events a', 'tppa a']
    );
    assert.equal(stores.api.mountInfo.Name, 'over the ninaAPI');
    assert.equal((await apiService.mountAction('info')).Response.Name, 'over the ninaAPI');
    bringBackV3(rig);
    await app.wait(40 * SECOND);
    assert.equal(stores.api.mountInfo.Name, rig.v3.topics.mount.Name);
    assert.deepEqual(oldSockets(app), []);
    const { length } = askedNina(rig);
    await app.wait(20 * SECOND);
    assert.equal(askedNina(rig).length, length);
    assert.equal(stores.api.isBackendReachable, true);
  }
  assert.equal(rig.direct, 0);
});

test('v3 cannot read one device: the ninaAPI is asked for that one, if there is one', async (t) => {
  const rig = addNina();
  nameTheOldMount(rig);
  const app = await open(t, rig);
  const { mount } = rig.v3.topics;
  rig.v3.change('mount', { error: { code: 'mount.readFailed', message: 'gone' } });
  await app.wait(6 * SECOND);
  assert.equal(stores.api.mountInfo.Name, 'over the ninaAPI');
  assert.deepEqual([...new Set(askedNina(rig))], ['GET /v2/api/equipment/mount/info']);
  assert.deepEqual(oldSockets(app), []);
  // Without one the last values stay, and the rest goes on.
  rig.noNinaApi = { status: 503, data: { code: 'ninaApi.notRunning', message: 'nobody' } };
  await app.wait(6 * SECOND);
  assert.equal(stores.api.mountInfo.Name, 'over the ninaAPI');
  assert.equal(stores.api.isBackendReachable, true);
  rig.v3.change('mount', mount);
  await app.settle();
  assert.equal(stores.api.mountInfo.Name, mount.Name);
  const { length } = askedNina(rig);
  await app.wait(10 * SECOND);
  assert.equal(askedNina(rig).length, length);
});

test('PINS, v3 cannot be read and there is no ninaAPI: nothing flickers', async (t) => {
  const rig = addRig('a', { pins: true, events });
  rig.noNinaApi = { status: 503, data: { code: 'ninaApi.notRunning', message: 'nobody' } };
  rig.answers['/api/get-api-port'] = () => -1;
  giveUpV3(rig);
  let changes = 0;
  t.after(
    watch(
      () => stores.api.isPINS,
      () => changes++,
      { flush: 'sync' }
    )
  );
  const app = await openApp(t, rig, { mode: 'v3' });
  await app.wait(30 * SECOND);
  assert.ok(changes <= 1, `${changes} changes`);
  assert.equal(stores.api.connectionIssue.type, 'api');
  bringBackV3(rig);
  await app.wait(30 * SECOND);
  assert.equal(stores.api.isPINS, true);
});

test('the rig takes its time with the first state: nothing old is opened meanwhile', async (t) => {
  const rig = addNina();
  rig.hold('/api/v3/state');
  const app = await openApp(t, rig, { mode: 'v3' });
  await app.wait(4 * SECOND);
  assert.equal(stores.api.isBackendReachable, false);
  assert.deepEqual([askedNina(rig), oldSockets(app)], [[], []]);
  rig.release('/api/v3/state');
  await app.wait(5 * SECOND);
  assert.equal(stores.api.isBackendReachable, true);
  assert.deepEqual([askedNina(rig), oldSockets(app)], [[], []]);
});

for (const [name, mode, change] of [
  ['the old mode', 'legacy', () => {}],
  ['the comparison mode', 'compare', () => {}],
  ['v3 with an older plugin', 'v3', (rig) => (rig.v3.isThere = false)],
]) {
  test(`${name}: everything as before`, async (t) => {
    const rig = addNina();
    change(rig);
    const app = await open(t, rig, mode);
    assert.equal(stores.api.isBackendReachable, true);
    assert.equal(getUrls().BASE_URL, 'http://a:1888/v2/api');
    assert.deepEqual(pathsOf(app), OLD);
    assert.equal(rig.forwarded, 0);
  });
}

test('the mode is changed and back: no request and no socket stays on the former way', async (t) => {
  const rig = addNina();
  const app = await open(t, rig);
  for (const [mode, sockets, counter] of [
    ['legacy', ['events a', 'tppa a'], 'forwarded'],
    ['v3', [], 'direct'],
  ]) {
    stores.settings.rigConnectionMode = mode;
    // The next pass of the polling notices it.
    await app.wait(3 * SECOND);
    const former = rig[counter];
    await app.wait(20 * SECOND);
    assert.equal(rig[counter], former);
    assert.deepEqual(
      app.openConnections().filter((entry) => /events|tppa/.test(entry)),
      sockets
    );
    assert.equal(stores.api.isBackendReachable, true);
  }
});

// Not in the contract, so it takes the way to the ninaAPI in every mode.
const REQUEST = '/v2/api/equipment/guider/clear-calibration';
/** A long request the rig works on until finish(): both tell what the app got for it so far. */
async function startRequest(app, rig) {
  rig.answers[REQUEST] = () => ({ Success: true, StatusCode: 200, Response: 'done' });
  rig.hold(REQUEST);
  let answer = null;
  apiService.guiderAction('clear-calibration').then((result) => (answer = result));
  await app.settle();
  return {
    answer: () => answer,
    async finish() {
      rig.release(REQUEST);
      await app.settle();
      return answer;
    },
  };
}

for (const [from, to] of [
  ['v3', 'legacy'],
  ['legacy', 'v3'],
]) {
  test(`${from} is changed to ${to}: a request under way still delivers its answer`, async (t) => {
    const rig = addNina();
    const app = await open(t, rig, from);
    const solve = await startRequest(app, rig);
    stores.settings.rigConnectionMode = to;
    await app.wait(5 * SECOND);
    assert.equal(stores.api.worksWithoutNinaApi, to === 'v3');
    assert.equal(solve.answer(), null);
    assert.equal((await solve.finish())?.Response, 'done');
  });
}

test('another rig is chosen: a request under way is given up', async (t) => {
  addNina('b');
  const rig = addNina('a');
  const app = await open(t, rig);
  const solve = await startRequest(app, rig);
  switchTo('b');
  await app.settle();
  assert.equal(solve.answer()?.StatusCode, 499);
});

test('a late answer of the old polling does not win over v3', async (t) => {
  const rig = addNina();
  const app = await open(t, rig, 'legacy');
  const INFO = '/v2/api/equipment/mount/info';
  rig.v3.change('mount', { Connected: true, AtPark: false, Name: 'v3' });
  rig.answers[INFO] = () => ({
    Success: true,
    StatusCode: 200,
    Response: { Connected: true, AtPark: true, Name: 'old' },
  });
  rig.hold(INFO);
  const answer = apiService
    .mountAction('info')
    .then(({ Response }) => stores.api.setInfoIfChanged('mountInfo', Response));
  await app.wait(3 * SECOND);
  stores.settings.rigConnectionMode = 'v3';
  // The pass that is held up goes on with the mode it finds then.
  const store = stores.api;
  store.fetchAllInfos();
  await app.wait(5 * SECOND);
  assert.equal(store.mountInfo.Name, 'v3');
  rig.release(INFO);
  assert.equal(await answer, false);
  await app.settle();
  assert.equal(store.mountInfo.Name, 'v3');
  // Nor does an autofocus it still saw running take back that the user has canceled it.
  store.afCancelled = true;
  store.handleApiResponses({ focuserAfResponse: { Success: true, autofocus_running: true } });
  assert.equal(store.afCancelled, true);
});

test('another rig decides for itself', async (t) => {
  const old = addNina('b');
  old.v3.isThere = false;
  const rig = addNina('a');
  const app = await open(t, rig);
  // The question to the first rig is still open when the second one is chosen.
  switchTo('b');
  await app.wait(20 * SECOND);
  assert.deepEqual(pathsOf(app), OLD);
  assert.equal(getUrls().BASE_URL, 'http://b:1888/v2/api');
  assert.equal(old.forwarded, 0);
  switchTo('a');
  await app.wait(20 * SECOND);
  assert.deepEqual([askedNina(rig), oldSockets(app)], [[], []]);
});

test('a late answer of the former rig decides nothing', async (t) => {
  const old = addNina('b');
  old.v3.isThere = false;
  const rig = addNina('a');
  rig.hold('/api/v3/info');
  const app = await openApp(t, rig, { mode: 'v3' });
  switchTo('b');
  await app.settle();
  rig.release('/api/v3/info');
  await app.wait(5 * SECOND);
  assert.equal(getUrls().BASE_URL, 'http://b:1888/v2/api');
  assert.equal(old.forwarded, 0);
});

test('the rig does not say what it can: it is asked again, not used the old way', async (t) => {
  const rig = addNina();
  rig.hold('/api/v3/info');
  const app = await openApp(t, rig, { mode: 'v3' });
  await app.wait(10 * SECOND);
  assert.equal(stores.api.isBackendReachable, false);
  assert.equal(stores.api.connectionIssue.type, 'unreachable');
  rig.held.delete('/api/v3/info');
  await app.wait(5 * SECOND);
  assert.equal(stores.api.isBackendReachable, true);
  assert.equal(rig.direct, 0);
});

test('a plugin that fails has not said what it can: usable, and asked again now and then', async (t) => {
  const rig = addNina();
  rig.v3.fails = { info: 500 };
  const app = await openApp(t, rig, { mode: 'v3' });
  // The app does not wait for it.
  assert.equal(stores.api.isBackendReachable, true);
  assert.equal(getUrls().BASE_URL, 'http://a:1888/v2/api');
  await app.show(TppaPage);
  const isQuestion = (entry) => entry === 'GET /api/v3/info';
  await app.wait(3 * ASK_AGAIN_MS);
  // rigClient.js asks as well, at the same pace at most after its first pauses of 1, 2, 4 and 8 s.
  const { length } = rig.requests.filter(isQuestion);
  assert.ok(length >= 4 && length <= 12, `${length} questions`);
  // No answer at all is no answer either, and the polling does not wait for it.
  rig.hold('/api/v3/info');
  await app.wait(ASK_AGAIN_MS);
  for (let second = 0; second < 20; second += 4) {
    rig.requests.length = 0;
    await app.wait(4 * SECOND);
    assert.ok(rig.requests.includes('GET /v2/api/version'), `no pass after ${second} s`);
  }
  assert.equal(stores.api.connectionIssue, null);
  rig.held.delete('/api/v3/info');
  rig.v3.fails = {};
  const solve = await startRequest(app, rig);
  await app.wait(2 * ASK_AGAIN_MS);
  assert.equal((await solve.finish())?.Response, 'done');
  const { direct } = rig;
  await app.wait(10 * SECOND);
  assert.equal(getUrls().BASE_URL, 'http://a:5000/api/nina');
  assert.equal(rig.direct, direct);
  assert.equal(stores.api.worksWithoutNinaApi, true);
  assert.equal(stores.api.isBackendReachable, true);
});

test('the ninaAPI is not running: like today when it cannot be reached, without toasts', async (t) => {
  const rig = addNina();
  giveUpV3(rig);
  const app = await open(t, rig);
  const solve = () => apiService.solvePreparedImage();
  for (const [status, code] of [
    [503, 'ninaApi.notRunning'],
    [502, 'ninaApi.noAnswer'],
  ]) {
    rig.noNinaApi = { status, data: { code, message: 'nobody answers' } };
    const answer = await solve();
    assert.deepEqual([answer.Success, answer.StatusCode], [false, 500]);
    assert.match(answer.Error, /^Connection failed:/);
    const image = { status, data: new Blob([JSON.stringify(rig.noNinaApi.data)]) };
    rig.noNinaApi = image;
    assert.match((await apiService.getImagePrepared(80)).data.Error, /^Connection failed:/);
    rig.noNinaApi = { status, data: { code, message: 'nobody answers' } };
    await app.wait(20 * SECOND);
    assert.equal(stores.api.isBackendReachable, false);
    assert.equal(stores.api.isApiConnected, false);
    assert.equal(stores.api.connectionIssue.type, 'api');
    assert.equal(stores.toasts.newMessage, false);
    rig.noNinaApi = null;
    await app.wait(10 * SECOND);
    assert.equal(stores.api.isBackendReachable, true);
    assert.equal(rig.direct, 0);
  }
});

test('an error of the ninaAPI itself stays as it is', async (t) => {
  const rig = addNina();
  giveUpV3(rig);
  await open(t, rig);
  rig.noNinaApi = { status: 503, data: { Success: false, StatusCode: 503, Error: 'busy' } };
  const answer = await apiService.solvePreparedImage();
  assert.deepEqual([answer.StatusCode, answer.Error], [503, 'busy']);
});

test('a command without an answer is not sent again', async (t) => {
  const rig = addNina();
  const app = await open(t, rig);
  rig.answers['/v2/api/equipment/guider/clear-calibration'] = () => ({});
  rig.noNinaApi = { status: 502, data: { code: 'ninaApi.noAnswer', message: 'gone' } };
  const command = apiService.guiderAction('clear-calibration');
  await app.settle();
  rig.noNinaApi = null;
  await command;
  await app.wait(30 * SECOND);
  assert.equal(rig.requests.filter((entry) => entry.endsWith('/clear-calibration')).length, 1);
});

test('the plugin was replaced by an older one meanwhile: back to the old way', async (t) => {
  const rig = addNina();
  const app = await open(t, rig);
  rig.v3.isThere = false;
  rig.noNinaApi = { status: 200, data: '<!DOCTYPE html>' };
  rig.refuses = ['v3'];
  app.connection('v3').drop();
  await app.wait(20 * SECOND);
  assert.equal(stores.api.isBackendReachable, true);
  assert.equal(app.connection('events').path, OLD[0]);
});

test('a resume opens only what a page has opened (FEHLERLISTE.md no. 53)', async (t) => {
  const app = await openApp(t, addNina(), { mode: 'v3' });
  await app.wait(5 * SECOND);
  await app.background();
  await app.foreground();
  await app.wait(5 * SECOND);
  assert.deepEqual(app.openConnections(), ['v3 a']);
});

test('long requests under way: a slew goes out at once, what waits does not outlive the rig', async (t) => {
  const rig = addNina();
  giveUpV3(rig);
  const app = await open(t, rig);
  rig.hold('/v2/api/prepared-image/solve');
  const solves = [1, 2, 3].map(() => apiService.solvePreparedImage());
  const count = (path) => rig.requests.filter((entry) => entry.endsWith(path)).length;
  apiService.slewAndCenter(1, 2);
  await app.settle();
  assert.equal(count('/mount/slew'), 1);

  // The rig is lost, or the app goes to the background: what waits leaves the queue.
  for (const lose of [() => stores.api.clearAllStates(), () => app.background()]) {
    let code = null;
    apiService.solvePreparedImage().then((answer) => (code = answer.StatusCode));
    await app.settle();
    assert.equal(count('/prepared-image/solve'), 3);
    await lose();
    await app.settle();
    assert.equal(code, 499);
    await app.wait(5 * SECOND);
  }
  rig.release('/v2/api/prepared-image/solve');
  await Promise.all(solves);
  assert.equal(count('/prepared-image/solve'), 3);
});
