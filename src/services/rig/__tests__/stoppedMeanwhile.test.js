// Real components whose request was stopped or overtaken: what comes after it must not go on as if
// it had worked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, loadComponent, openApp, stores } from './realApp.js';

const EndNight = await loadComponent('@/components/simpleMode/SimpleEndNightModal.vue');
const SlewButton = await loadComponent('@/components/mount/ButtonSlewCenterRotate.vue');
const LiveStack = await loadComponent('@/plugins/livestack/views/LiveStack.vue');
const { default: apiService } = await import('@/services/apiService');
const { useLivestackStore } = await import('@/plugins/livestack/store/livestackStore');
const { useSequenceStore } = await import('@/store/sequenceStore');

const NOBODY_KNOWS = { Success: false, StatusCode: 499, Error: 'canceled' };
const DONE = { Success: true, StatusCode: 200, Response: '' };

async function open(t, component, props = {}) {
  const app = await openApp(t, addRig('a'), { mode: 'v3' });
  await app.wait(5000);
  await app.show({
    ...component,
    props: Object.fromEntries(
      Object.entries({ ...component.props, ...props }).map(([name, value]) => [
        name,
        name in props ? { default: value } : value,
      ])
    ),
  });
  await app.settle();
  return app;
}

for (const [answer, actions] of [
  [NOBODY_KNOWS, ['failed', undefined]],
  [DONE, ['ok', 'ok']],
]) {
  test(`end of the night, the stop answers ${answer.StatusCode}`, async (t) => {
    const parked = t.mock.method(apiService, 'mountAction', async () => {
      stores.api.mountInfo.AtPark = true;
      return DONE;
    });
    t.mock.method(apiService, 'sequenceAction', async () => answer);
    const app = await open(t, EndNight, { show: true });
    const dialog = app.pageState();
    dialog.actions = ['stopSequence', 'parkMount'];
    Object.assign(dialog.selected, { stopSequence: true, parkMount: true });
    const run = dialog.run();
    await app.wait(3000);
    await run;
    assert.deepEqual([dialog.results.stopSequence, dialog.results.parkMount], actions);
    assert.equal(parked.mock.callCount(), actions[1] ? 1 : 0);
  });
}

for (const [answer, count] of [
  [NOBODY_KNOWS, 0],
  [DONE, 1],
]) {
  test(`a slew that ends with ${answer.StatusCode} is finished: ${count}`, async (t) => {
    t.mock.method(apiService, 'slewAndCenter', async () => answer);
    const shown = t.mock.method(stores.toasts, 'showToast', () => {});
    const emitted = [];
    const setup = (props, { expose }) =>
      SlewButton.setup(props, { expose, emit: (name) => emitted.push(name) });
    const app = await open(t, { ...SlewButton, setup }, { raAngle: 1, decAngle: 2 });
    // No unparking before it
    stores.api.mountInfo.AtPark = false;
    shown.mock.resetCalls();
    await app.pageState().slew();
    assert.deepEqual(emitted, count ? ['finished'] : []);
    if (!count) assert.equal(shown.mock.callCount(), 0);
  });
}

test('a stop of the sequence nobody knows about says nothing', async (t) => {
  t.mock.method(apiService, 'sequenceAction', async () => NOBODY_KNOWS);
  const shown = t.mock.method(stores.toasts, 'showToast', () => {});
  await useSequenceStore().stopSequence();
  assert.equal(shown.mock.callCount(), 0);
});

test('livestack: only the latest load shows its picture or its error', async (t) => {
  const loads = [];
  t.mock.method(apiService, 'getLivestackImage', (target, filter) => {
    return new Promise((resolve, reject) => loads.push({ filter, resolve, reject }));
  });
  const revoked = t.mock.method(URL, 'revokeObjectURL', () => {});
  const app = await open(t, LiveStack);
  const page = app.pageState();
  const store = useLivestackStore();
  loads.length = 0;
  const load = (filter) => page.loadImage('M 31', filter, true);
  const [first, second, third] = [load('Red'), load('Green'), load('Blue')];
  loads[1].resolve('blob:green');
  await second;
  assert.equal(page.isLoading, true);
  loads[2].resolve('blob:blue');
  await third;
  loads[0].reject(Object.assign(new Error('gone'), { status: 404 }));
  await first;
  assert.deepEqual(
    [store.currentImageUrl, store.currentImageFilter, page.errorMessage, page.isLoading],
    ['blob:blue', 'Blue', null, false]
  );
  assert.equal(revoked.mock.calls.filter(({ arguments: [url] }) => url === 'blob:green').length, 1);

  for (const [status, isShown] of [
    [499, false],
    [404, true],
  ]) {
    const last = load('Red');
    loads.at(-1).reject(Object.assign(new Error('gone'), { status }));
    await last;
    assert.equal(Boolean(page.errorMessage), isShown);
    assert.equal(page.isLoading, false);
  }
});
