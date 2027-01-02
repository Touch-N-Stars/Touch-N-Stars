import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { useDeclination } from '../useDeclination.js';

/** Like NINA: it takes an angle and gives its parts back. */
function setup(degrees) {
  const coords = ref({});
  const store = (angle) => {
    const seconds = Math.round(Math.abs(angle) * 3600);
    coords.value = {
      NegativeDec: angle < 0,
      DecDegrees: Math.floor(seconds / 3600),
      DecMinutes: Math.floor((seconds % 3600) / 60),
      DecSeconds: seconds % 60,
    };
  };
  store(degrees);
  const saved = [];
  const dec = useDeclination(
    () => coords.value,
    (angle) => {
      saved.push(angle);
      store(angle);
    }
  );
  return { ...dec, saved, store };
}

test('changing the minutes of -0° 30 keeps the sign', () => {
  const { saveDecMinutes, saveDecSeconds, decDeg, saved } = setup(-0.5);
  assert.ok(Object.is(decDeg.value, -0));
  saveDecMinutes(45);
  saveDecSeconds(36);
  assert.deepEqual(saved, [-0.75, -0.76]);
});

test('-0 typed before the minutes is not forgotten, although the backend knows no -0', () => {
  const { saveDecDegrees, saveDecMinutes, decDeg, saved, store } = setup(0);
  saveDecDegrees(-0);
  assert.ok(Object.is(decDeg.value, -0));
  saveDecMinutes(30);
  assert.equal(saved.at(-1), -0.5);
  store(0.25);
  assert.ok(Object.is(decDeg.value, 0), 'another target has its own sign');
});

test('0 makes it positive', () => {
  const { saveDecDegrees, saved } = setup(-0.5);
  saveDecDegrees(0);
  assert.deepEqual(saved, [0.5]);
});
