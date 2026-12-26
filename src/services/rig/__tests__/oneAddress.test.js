// The way to the ninaAPI: through the plugin only (CONTRACT.md, "The ninaAPI"), or as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, loadComponent, openApp, stores } from './realApp.js';
import apiService from '@/services/apiService';
import { getUrls } from '@/services/api/core';
import { ASK_AGAIN_MS } from '../rigConnections.js';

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
const NEW = ['/ws/nina/socket', '/ws/nina/tppa'];

async function open(t, rig, mode = 'v3') {
  const app = await openApp(t, rig, { mode });
  await app.wait(5 * SECOND);
  await app.show(TppaPage);
  await app.settle();
  return app;
}

test('v3: not a single request or socket goes to the ninaAPI itself', async (t) => {
  const rig = addNina();
  const app = await open(t, rig);
  assert.equal(stores.api.isBackendReachable, true);
  assert.equal(getUrls().BASE_URL, 'http://a:5000/api/nina');
  assert.deepEqual(pathsOf(app), NEW);
  await app.background();
  await app.foreground();
  await app.wait(20 * SECOND);
  assert.equal(rig.direct, 0);
  assert.ok(rig.forwarded > 0);
  assert.deepEqual(pathsOf(app), NEW);
});

for (const [name, mode, change] of [
  ['the old mode', 'legacy', () => {}],
  ['the comparison mode', 'compare', () => {}],
  ['v3 with an older plugin', 'v3', (rig) => (rig.v3.isThere = false)],
  [
    'v3 without the capability',
    'v3',
    (rig) =>
      (rig.answers['/api/v3/info'] = () => ({
        ...rig.v3.answer('info'),
        capabilities: { ninaApi: false },
      })),
  ],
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
  for (const [mode, paths, counter] of [
    ['legacy', OLD, 'forwarded'],
    ['v3', NEW, 'direct'],
  ]) {
    stores.settings.rigConnectionMode = mode;
    // The next pass of the polling notices it.
    await app.wait(3 * SECOND);
    const former = rig[counter];
    await app.wait(20 * SECOND);
    assert.equal(rig[counter], former);
    assert.deepEqual(pathsOf(app), paths);
    assert.deepEqual(
      app.openConnections().filter((entry) => /events|tppa/.test(entry)),
      ['events a', 'tppa a']
    );
    assert.equal(stores.api.isBackendReachable, true);
  }
});

const SOLVE = '/v2/api/prepared-image/solve';
/** A long request the rig works on until finish(): both tell what the app got for it so far. */
async function startSolve(app, rig) {
  rig.answers[SOLVE] = () => ({ Success: true, StatusCode: 200, Response: 'solved' });
  rig.hold(SOLVE);
  let answer = null;
  apiService.solvePreparedImage().then((result) => (answer = result));
  await app.settle();
  return {
    answer: () => answer,
    async finish() {
      rig.release(SOLVE);
      await app.settle();
      return answer;
    },
  };
}

for (const [from, to, path] of [
  ['v3', 'legacy', OLD[0]],
  ['legacy', 'v3', NEW[0]],
]) {
  test(`${from} is changed to ${to}: a request under way still delivers its answer`, async (t) => {
    const rig = addNina();
    const app = await open(t, rig, from);
    const solve = await startSolve(app, rig);
    stores.settings.rigConnectionMode = to;
    await app.wait(5 * SECOND);
    assert.equal(app.connection('events').path, path);
    assert.equal(solve.answer(), null);
    assert.equal((await solve.finish())?.Response, 'solved');
  });
}

test('another rig is chosen: a request under way is given up', async (t) => {
  addNina('b');
  const rig = addNina('a');
  const app = await open(t, rig);
  const solve = await startSolve(app, rig);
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
  assert.deepEqual(pathsOf(app), NEW);
  assert.equal(rig.direct, 0);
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
  const solve = await startSolve(app, rig);
  await app.wait(2 * ASK_AGAIN_MS);
  assert.equal((await solve.finish())?.Response, 'solved');
  const { direct } = rig;
  await app.wait(10 * SECOND);
  assert.equal(getUrls().BASE_URL, 'http://a:5000/api/nina');
  assert.equal(rig.direct, direct);
  assert.deepEqual(pathsOf(app), NEW);
  assert.equal(stores.api.isBackendReachable, true);
});

test('the ninaAPI is not running: like today when it cannot be reached, without toasts', async (t) => {
  const rig = addNina();
  const app = await open(t, rig);
  for (const [status, code] of [
    [503, 'ninaApi.notRunning'],
    [502, 'ninaApi.noAnswer'],
  ]) {
    rig.noNinaApi = { status, data: { code, message: 'nobody answers' } };
    const answer = await apiService.cameraAction('info');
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
  await app.wait(20 * SECOND);
  assert.equal(stores.api.isBackendReachable, true);
  assert.deepEqual(app.connection('events').path, OLD[0]);
});

test('a resume opens only what a page has opened (FEHLERLISTE.md no. 53)', async (t) => {
  const app = await openApp(t, addNina(), { mode: 'v3' });
  await app.wait(5 * SECOND);
  await app.background();
  await app.foreground();
  await app.wait(5 * SECOND);
  assert.deepEqual(app.openConnections(), ['events a', 'v3 a']);
});

test('long requests under way: a slew goes out at once, what waits does not outlive the rig', async (t) => {
  const rig = addNina();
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
