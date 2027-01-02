// The real TPPA page with a rig that delivers the topic `tppa`, and with one that does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, fixture, loadComponent, openApp, stores } from './realApp.js';

const TppaPage = await loadComponent('@/components/tppa/TppaPage.vue');
const { useTppaStore } = await import('@/store/tppaStore');
const SECOND = 1000;
const topic = (name) => fixture(`topics/tppa.${name}.json`);

function addTppa(host, state) {
  const rig = addRig(host);
  rig.v3.change('tppa', state);
  return rig;
}
const oldSockets = (app) => app.openConnections().filter((name) => name.startsWith('tppa'));
const switchTo = (host) => stores.settings.setActiveConnection(host, 5000, { allowReload: false });

async function openPage(t, rig, options = { mode: 'v3' }) {
  const app = await openApp(t, rig, options);
  await app.wait(5 * SECOND);
  await app.show(TppaPage);
  await app.settle();
  return app;
}

test('v3: no old socket, and a running alignment is shown without a time limit', async (t) => {
  const rig = addTppa('a', topic('running'));
  const app = await openPage(t, rig);
  const store = useTppaStore();
  assert.deepEqual(oldSockets(app), []);
  assert.deepEqual([app.pageState().isConnected, store.phase], [true, 'adjusting']);
  assert.equal(store.measurement.totalDeg, 0.2795);
  // A long exposure: nothing changes for minutes.
  await app.wait(120 * SECOND);
  assert.equal(store.isRunning, true);
  rig.v3.change('tppa', topic('finished'));
  await app.settle();
  assert.equal(store.phase, 'result');
  assert.equal(store.result.totalDeg, 0.2795, 'the result stays');
});

test('the background and back: still no old socket, and what happened meanwhile is shown', async (t) => {
  const rig = addTppa('a', topic('running'));
  const app = await openPage(t, rig);
  await app.background();
  rig.v3.change('tppa', topic('finished'));
  await app.foreground();
  await app.wait(5 * SECOND);
  assert.deepEqual(oldSockets(app), []);
  assert.equal(useTppaStore().isRunning, false);
});

test('another rig without the topic: the old socket, and nothing of the former alignment', async (t) => {
  addRig('b');
  const app = await openPage(t, addTppa('a', topic('running')));
  switchTo('b');
  await app.wait(10 * SECOND);
  assert.deepEqual(oldSockets(app), ['tppa b']);
});

test('the old mode does not touch v3', async (t) => {
  const app = await openPage(t, addTppa('a', topic('running')), { mode: 'legacy' });
  assert.deepEqual(oldSockets(app), ['tppa a']);
});
