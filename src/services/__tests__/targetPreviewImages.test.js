import test from 'node:test';
import assert from 'node:assert/strict';
import apiService from '@/services/apiService';
import { loadTargetPreviewImage } from '@/services/targetPreviewImages';

const settle = () => new Promise((resolve) => setImmediate(resolve));
let nextRa = 1;

// answer(call) returns a URL or null for a request that never gets an answer
function setup(t, answer) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 + nextRa * 1_000_000 });
  const calls = [];
  t.mock.method(apiService, 'searchTargetPic', (_w, _h, _fov, ra, _dec, useCache, signal) => {
    const call = { ra, useCache, signal };
    calls.push(call);
    const url = answer(call);
    if (url) return Promise.resolve(url);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error())));
  });
  globalThis.Image = class {
    set src(_url) {
      queueMicrotask(() => this.onload());
    }
  };
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        drawImage() {},
        getImageData: () => ({ data: [90, 90, 90, 255, 20, 20, 20, 255] }),
      }),
    }),
  };
  t.after(() => {
    delete globalThis.Image;
    delete globalThis.document;
  });
  const request = () => {
    const controller = new AbortController();
    const position = { raDeg: nextRa++, decDeg: 10, fovDeg: 2 };
    return { controller, image: loadTargetPreviewImage(position, controller.signal) };
  };
  return { calls, request };
}

test('a survey without an answer times out, later targets go straight to the cache', async (t) => {
  const { calls, request } = setup(t, ({ useCache }) => (useCache ? 'blob:cache' : null));
  const first = request();
  const second = request();
  await settle();
  assert.equal(calls.length, 1);
  t.mock.timers.tick(15_000);
  assert.equal(await first.image, 'blob:cache');
  assert.equal(await second.image, 'blob:cache');
  assert.deepEqual(
    calls.map((call) => call.useCache),
    [false, true, true]
  );
});

test('a closed preview frees the queue at once and skips the cache fallback', async (t) => {
  let hang = true;
  const { calls, request } = setup(t, () => (hang ? null : 'blob:sky'));
  const first = request();
  const waiting = request();
  const last = request();
  await settle();
  hang = false;
  waiting.controller.abort();
  first.controller.abort();
  assert.equal(await first.image, '');
  assert.equal(await waiting.image, '');
  assert.equal(await last.image, 'blob:sky');
  assert.deepEqual(
    calls.map((call) => call.useCache),
    [false, false],
    'one request each for the first and the last target'
  );
});
