import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick, ref } from 'vue';
import { useScrollGuard } from '@/composables/useScrollGuard';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

async function setup(t) {
  globalThis.getComputedStyle = (el) => ({ overflowY: el.overflowY });
  const listeners = {};
  const overlay = {
    scrollHeight: 800,
    clientHeight: 800,
    overflowY: 'visible',
    addEventListener: (type, listener) => (listeners[type] = listener),
    removeEventListener: (type) => delete listeners[type],
  };
  const list = {
    scrollHeight: 500,
    clientHeight: 200,
    scrollTop: 0,
    overflowY: 'auto',
    parentElement: overlay,
  };
  const row = { scrollHeight: 48, clientHeight: 48, overflowY: 'visible', parentElement: list };
  const header = { ...row, parentElement: overlay };

  const element = ref(null);
  const { unmount } = mountComposable(() => useScrollGuard(element));
  t.after(() => {
    unmount();
    delete globalThis.getComputedStyle;
  });
  element.value = overlay;
  await nextTick();

  const fire = (type, event) => {
    let prevented = false;
    listeners[type]({ cancelable: true, preventDefault: () => (prevented = true), ...event });
    return prevented;
  };
  const at = (x, y) => ({ clientX: x, clientY: y });
  // Finger moves by (dx, dy); returns whether the page was kept from scrolling.
  const swipe = (target, dx, dy) => {
    fire('touchstart', { target, touches: [at(100, 100)] });
    return fire('touchmove', { target, touches: [at(100 + dx, 100 + dy)] });
  };
  return { listeners, element, list, row, header, fire, at, swipe };
}

test('a swipe scrolls the list while it has room, and never the page', async (t) => {
  const { list, row, swipe } = await setup(t);
  assert.equal(swipe(row, 0, -30), false, 'towards the end: the list follows');
  assert.equal(swipe(row, 0, 30), true, 'already at the start');
  list.scrollTop = 299.5;
  assert.equal(swipe(row, 0, -30), true, 'at the end, fractional position');
  assert.equal(swipe(row, 0, 30), false);
});

test('a swipe beside the list or in one that fits is dropped', async (t) => {
  const { list, row, header, swipe } = await setup(t);
  assert.equal(swipe(header, 0, -30), true);
  list.scrollHeight = 200;
  assert.equal(swipe(row, 0, -30), true);
});

test('sideways swipes, sliders and pinches are left alone', async (t) => {
  const { header, swipe, fire, at } = await setup(t);
  assert.equal(swipe(header, 30, 5), false);
  assert.equal(swipe({ ...header, type: 'range' }, 2, 30), false);
  const touches = [at(0, 0), at(50, 50)];
  fire('touchstart', { target: header, touches });
  assert.equal(fire('touchmove', { target: header, touches }), false);
});

test('the wheel behaves like a swipe, ctrl + wheel still zooms', async (t) => {
  const { row, header, fire } = await setup(t);
  const wheel = (target, deltaY, extra) => fire('wheel', { target, deltaX: 0, deltaY, ...extra });
  assert.equal(wheel(row, 40), false);
  assert.equal(wheel(row, -40), true);
  assert.equal(wheel(header, 40), true);
  assert.equal(wheel(header, 40, { ctrlKey: true }), false);
});

test('the listeners go with the overlay', async (t) => {
  const { listeners, element } = await setup(t);
  assert.equal(Object.keys(listeners).length, 3);
  element.value = null;
  await nextTick();
  assert.deepEqual(listeners, {});
});
