import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTick } from 'vue';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { default: apiService } = await import('@/services/apiService');
const { useManualCoordinates } = await import('@/composables/useManualCoordinates');
const { useSkyAtlas } = await import('@/composables/useSkyAtlas');
const { useFramingStore } = await import('@/store/framingStore');
const { useToastStore } = await import('@/store/toastStore');
const { apiStore } = await import('@/store/store');
const { altAzToRaDec, parseAngleInput } = await import('@/utils/utils');

const M31 = { Name: 'M 31', RA: 10.6847, Dec: 41.2687 };
const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);

function setup(t) {
  freshPinia();
  const store = apiStore();
  store.profileInfo = { AstrometrySettings: { Latitude: 48, Longitude: 11 } };
  // Typing and opening the atlas must not reach the mount
  const slew = t.mock.method(apiService, 'slewAndCenter', async () => ({ Success: true }));
  const { result, unmount } = mountComposable(
    () => ({ manual: useManualCoordinates(), atlas: useSkyAtlas() }),
    { plugins: [i18n] }
  );
  t.after(() => {
    unmount();
    assert.equal(slew.mock.callCount(), 0);
  });
  const toasts = [];
  t.mock.method(useToastStore(), 'showToast', (toast) => toasts.push(toast));
  const { fields, commitRaDec, commitAltAz } = result.manual;
  // What the page does when a field is left
  const type = async (field, text) => {
    fields[field].value = text;
    (field === 'ra' || field === 'dec' ? commitRaDec : commitAltAz)(field);
    await nextTick();
  };
  return { ...result, fields, type, toasts, store, framingStore: useFramingStore() };
}

test('typing another RA over a chosen object drops the object', async (t) => {
  const { framingStore, type, fields, atlas, store } = setup(t);
  framingStore.chooseTarget(M31);
  framingStore.$patch({ rotationAngle: 57, isMosaicMode: true });
  await nextTick();
  assert.equal(fields.ra.value, '0:42:44.3');

  await type('ra', '12:00:00');
  assert.equal(framingStore.selectedItem, null);
  assert.equal(framingStore.chosenTarget, null);
  assert.equal(framingStore.RAangle, 180);
  assert.equal(framingStore.DECangle, M31.Dec);
  assert.match(framingStore.RAangleString, /^12:00:00/);
  // Rotation and mosaic belonged to the object
  assert.equal(framingStore.rotationAngle, 0);
  assert.equal(framingStore.isMosaicMode, false);

  // Opened on purpose it is a target again, under its own name
  atlas.openFramingTarget();
  assert.equal(store.skyAtlasPlan.coordinates.raDeg, 180);
  assert.doesNotMatch(framingStore.chosenTarget.name, /M 31/);
  assert.equal(framingStore.chosenTarget.raDeg, 180);
});

test('another Dec, Alt or Az drops the object as well', async (t) => {
  const { framingStore, type } = setup(t);
  for (const [field, text] of [
    ['dec', '-05:00:00'],
    ['alt', '45'],
    ['az', '200,5'],
  ]) {
    framingStore.chooseTarget(M31);
    await nextTick();
    await type(field, text);
    assert.equal(framingStore.chosenTarget, null, field);
    assert.equal(framingStore.hasPosition, true, field);
    framingStore.clearTarget();
    await nextTick();
  }
});

test('leaving a field without another value keeps the object and its exact position', async (t) => {
  const { framingStore, type, fields, manual } = setup(t);
  framingStore.chooseTarget(M31);
  framingStore.rotationAngle = 57;
  await nextTick();
  for (const field of ['ra', 'dec', 'alt', 'az']) await type(field, fields[field].value);
  await type('ra', '00:42:44.3');
  await type('dec', '41:16:07.3');
  manual.showAltAz();
  assert.deepEqual(framingStore.chosenTarget, { name: 'M 31', raDeg: M31.RA, decDeg: M31.Dec });
  assert.equal(framingStore.rotationAngle, 57);
});

test('moving the frame is no typing: the object stays', async (t) => {
  const { framingStore, fields } = setup(t);
  framingStore.chooseTarget(M31);
  framingStore.rotationAngle = 57;
  await nextTick();
  // As the framing assistant writes it
  framingStore.$patch({
    RAangle: 11,
    DECangle: 41.5,
    RAangleString: '0:44:00.0',
    DECangleString: '+41:30:00.0',
  });
  await nextTick();
  assert.deepEqual(framingStore.chosenTarget, { name: 'M 31', raDeg: 11, decDeg: 41.5 });
  assert.equal(framingStore.rotationAngle, 57);
  assert.equal(fields.ra.value, '0:44:00.0');
});

test('a favorite keeps its name, rotation and mosaic', async (t) => {
  const { framingStore, atlas, store } = setup(t);
  // As FavTargets.vue writes it
  framingStore.$patch({
    RAangle: 83.822,
    DECangle: -5.391,
    RAangleString: '5:35:17.3',
    DECangleString: '-05:23:27.6',
    selectedItem: { Name: 'M 42', RA: 83.822, Dec: -5.391 },
    rotationAngle: 25,
    isMosaicMode: true,
    mosaicCols: 3,
  });
  await nextTick();
  atlas.openFramingTarget();
  assert.deepEqual(framingStore.chosenTarget, { name: 'M 42', raDeg: 83.822, decDeg: -5.391 });
  assert.equal(store.skyAtlasPlan.positionAngle, 25);
  assert.equal(store.skyAtlasPlan.mosaic.columns, 3);
});

test('complete coordinates open in the atlas without an object chosen before', async (t) => {
  const { framingStore, type, atlas, store } = setup(t);
  await type('ra', '05:35:17');
  await type('dec', '-05:23:28');
  assert.equal(framingStore.chosenTarget, null);
  assert.equal(atlas.openFramingTarget(), true);
  near(store.skyAtlasPlan.coordinates.raDeg, 83.8208333333);
  near(store.skyAtlasPlan.coordinates.decDeg, -5.3911111111);
  near(framingStore.chosenTarget.raDeg, 83.8208333333);
});

test('even the pole can be typed in, though the store starts there', async (t) => {
  const { framingStore, type, atlas, store } = setup(t);
  await type('ra', '00:00:00');
  await type('dec', '+90:00:00');
  assert.equal(framingStore.hasPosition, true);
  atlas.openFramingTarget();
  assert.deepEqual(store.skyAtlasPlan.coordinates, { raDeg: 0, decDeg: 90, frame: 'J2000' });
});

test('one half of the coordinates is no position', async (t) => {
  for (const [field, text] of [
    ['ra', '12:00:00'],
    ['dec', '20:00:00'],
    ['alt', '45'],
    ['az', '180'],
  ]) {
    const { framingStore, type, fields, atlas, store } = setup(t);
    await type(field, text);
    assert.equal(framingStore.hasPosition, false, field);
    assert.equal(fields[field].value, text, 'what was typed stays');
    atlas.openFramingTarget();
    assert.equal(store.skyAtlasPlan, null, field);
    assert.equal(framingStore.chosenTarget, null, field);
  }
});

test('an emptied or unreadable field leaves no target behind', async (t) => {
  const { framingStore, type, fields, toasts, atlas, store } = setup(t);
  for (const [field, text, reported] of [
    ['ra', '', 0],
    ['ra', '12:00', 1],
    ['ra', '25:00:00', 1],
    ['dec', '91:00:00', 1],
    ['alt', '', 0],
    ['alt', '95', 1],
    ['az', '12:3', 1],
  ]) {
    framingStore.chooseTarget(M31);
    await nextTick();
    toasts.length = 0;
    await type(field, text);
    assert.equal(framingStore.chosenTarget, null, `${field} ${text}`);
    assert.equal(framingStore.hasPosition, false, `${field} ${text}`);
    assert.equal(fields[field].value, text);
    assert.equal(toasts.length, reported, `${field} ${text}`);
    atlas.openFramingTarget();
    assert.equal(store.skyAtlasPlan, null);
  }
  // Filled in again, the field that was left alone counts as well
  framingStore.chooseTarget(M31);
  await nextTick();
  await type('ra', '');
  await type('ra', '12:00:00');
  assert.equal(framingStore.RAangle, 180);
  near(framingStore.DECangle, M31.Dec, 1e-4);
});

test('Alt and Az become a position and show up as RA and Dec', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 21, 20) });
  const { framingStore, type, fields, manual } = setup(t);
  await type('alt', '45');
  await type('az', '180,5');
  const expected = altAzToRaDec(45, 180.5, 48, 11);
  near(framingStore.RAangle, ((expected.ra % 360) + 360) % 360);
  near(framingStore.DECangle, expected.dec);
  assert.equal(fields.ra.value, framingStore.RAangleString);
  assert.equal(fields.dec.value, framingStore.DECangleString);
  assert.equal(manual.source.value, 'altAz');
});

test('a target chosen after typing replaces the typed position', async (t) => {
  const { framingStore, type, fields } = setup(t);
  await type('ra', '12:00:00');
  await type('dec', '20:00:00');
  framingStore.chooseNewTarget(M31);
  await nextTick();
  assert.equal(framingStore.chosenTarget.name, 'M 31');
  assert.equal(framingStore.positionTyped, false);
  assert.equal(fields.ra.value, '0:42:44.3');
});

test('angles are read completely or not at all', () => {
  for (const [text, value] of [
    ['12.5', 12.5],
    ['-12,5', -12.5],
    ['12:30:00', 12.5],
    ['-0:30:00', -0.5],
    ['0:30:00', 0.5],
    ['12:30', null],
    ['12abc', null],
    ['1:75:00', null],
    ['', null],
  ])
    assert.equal(parseAngleInput(text), value, text);
});
