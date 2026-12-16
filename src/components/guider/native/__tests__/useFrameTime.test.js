import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScope, nextTick, ref } from 'vue';
import { useFrameTime } from '../useFrameTime.js';

test('only visible live frames with a timestamp run the age timer', async (t) => {
  const start = Date.parse('2026-01-02T03:04:05Z');
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: start });
  const scope = effectScope();
  t.after(() => scope.stop());
  const timestamp = ref(undefined);
  const active = ref(true);
  const stopped = ref(false);
  const label = scope.run(() =>
    useFrameTime(
      () => timestamp.value,
      () => stopped.value,
      () => active.value,
      (seconds) => String(seconds)
    )
  );
  assert.equal(label.value, '');
  timestamp.value = new Date(start).toISOString();
  await nextTick();
  t.mock.timers.tick(2000);
  assert.equal(label.value, '2');
  stopped.value = true;
  await nextTick();
  t.mock.timers.tick(60000);
  assert.equal(label.value, new Date(start).toLocaleTimeString());
  stopped.value = false;
  await nextTick();
  assert.equal(label.value, '62');
  active.value = false;
  await nextTick();
  t.mock.timers.tick(5000);
  assert.equal(label.value, '62');
  active.value = true;
  await nextTick();
  assert.equal(label.value, '67');
  scope.stop();
  t.mock.timers.tick(1000);
  assert.equal(label.value, '67');
});
