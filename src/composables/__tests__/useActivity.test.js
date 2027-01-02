import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

installBrowserGlobals();

const { useProgressStore } = await import('@/store/progressStore');
const { useActivityList, useCurrentActivity } = await import('@/composables/useActivity');

const NONE = { progress: -1, maxProgress: 1 };

function setup(t, composable) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  freshPinia();
  const store = useProgressStore();
  const app = mountComposable(composable);
  t.after(() => app.unmount());
  return {
    shown: app.result,
    send: async (source, status, rest = NONE) => {
      const state = status ? 'update' : 'delete';
      store.handleProgressMessage({ source, state, status, ...rest });
      await nextTick();
    },
    wait: async (ms) => {
      t.mock.timers.tick(ms);
      await nextTick();
    },
  };
}

test('counts within a step pass at once', async (t) => {
  const { shown, send } = setup(t, useCurrentActivity);
  assert.equal(shown.value, null);
  await send('Imaging', 'Exposing 0 s / 4 s', { progress: 0, maxProgress: 1 });
  await send('Imaging', 'Exposing 1 s / 4 s', { progress: 0.25, maxProgress: 1 });
  assert.equal(shown.value.text, 'Exposing 1 s / 4 s');
  assert.equal(shown.value.percent, 25);
});

test('steps that come and go within the reading time are skipped, without an idle gap', async (t) => {
  const { shown, send, wait } = setup(t, useCurrentActivity);
  await send('Imaging', 'Downloading');
  await wait(300);
  await send('Imaging', '');
  await send('Image', 'Stretching');
  await send('Image', 'Detecting stars');
  assert.equal(shown.value.text, 'Downloading');
  await wait(700);
  assert.equal(shown.value.text, 'Detecting stars');
  await send('Image', '');
  await wait(999);
  assert.equal(shown.value.text, 'Detecting stars');
  await wait(1);
  assert.equal(shown.value, null);
});

test('a step with a bar wins over a later one without, the rest is counted', async (t) => {
  const { shown, send } = setup(t, useCurrentActivity);
  await send('Imaging', 'Exposing 1 s / 4 s', { progress: 5, maxProgress: 4 });
  await send('Guider', 'Settling');
  assert.equal(shown.value.source, 'Imaging');
  assert.equal(shown.value.percent, 100);
  assert.equal(shown.value.others, 1);
});

test('the list ends each source on its own, updates of the others do not delay that', async (t) => {
  const { shown, send, wait } = setup(t, useActivityList);
  await send('Imaging', 'Exposing 1 s', {
    ...NONE,
    status2: 'Frame 2 / 10',
    progress2: 2,
    maxProgress2: 10,
  });
  await send('Guider', 'Settling');
  await wait(500);
  assert.deepEqual(shown.value[0].lines, [
    { text: 'Exposing 1 s', percent: null },
    { text: 'Frame 2 / 10', percent: 20 },
  ]);
  await send('Guider', '');
  await wait(600);
  await send('Imaging', 'Exposing 2 s');
  await wait(400);
  assert.deepEqual(
    shown.value.map((activity) => activity.source),
    ['Imaging']
  );
});

test('the list leaves out a source that is over at once, updates do not postpone the others', async (t) => {
  const { shown, send, wait } = setup(t, useActivityList);
  await send('Save', 'Saving picture');
  await send('Imaging', 'Exposing 0 s');
  await wait(300);
  await send('Save', '');
  await send('Imaging', 'Exposing 1 s');
  assert.deepEqual(shown.value, []);
  await wait(200);
  assert.deepEqual(
    shown.value.map((activity) => activity.source),
    ['Imaging']
  );
});

test('only the English lines of the built-in guider are translated', async (t) => {
  const { shown, send } = setup(t, useCurrentActivity);
  await send('Guider', 'Calibrating: Dec play: North 598 ms');
  assert.equal(shown.value.text, 'Calibrating: Measuring Dec backlash, North 598 ms');
});
