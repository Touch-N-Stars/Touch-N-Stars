import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';
import { mountComposable } from '../../test-helpers/pollingTestEnv.js';

installBrowserGlobals();

const { default: i18n } = await import('@/i18n');
const { useSkyAtlas } = await import('@/composables/useSkyAtlas');
const { createAtlasTarget } = await import('@/integrations/celestiaAtlas/handoff');
const { useFramingStore } = await import('@/store/framingStore');
const { apiStore } = await import('@/store/store');

// PlateSolvePlus slews to framingStore.chosenTarget.
const M31 = { Name: 'M 31', RA: 10.6847, Dec: 41.2687, 'Common names': 'Andromeda Galaxy' };
const M42 = { name: 'M 42', raDeg: 83.822, decDeg: -5.391 };

function setup(t) {
  freshPinia();
  const { result, unmount } = mountComposable(useSkyAtlas, { plugins: [i18n] });
  t.after(unmount);
  return { atlas: result, framingStore: useFramingStore() };
}

test('there is no target to slew to before one was chosen', (t) => {
  const { framingStore } = setup(t);
  assert.equal(framingStore.chosenTarget, null);
  // Coordinates alone, like the pole the store starts with, are no choice
  framingStore.RAangle = 12;
  assert.equal(framingStore.chosenTarget, null);
});

test('an unusable position leaves no target, not the one before', (t) => {
  const { framingStore } = setup(t);
  for (const [RA, Dec] of [
    [undefined, 10],
    [null, 10],
    [NaN, 10],
    ['10', 10],
    [-1, 10],
    [10, 91],
  ]) {
    framingStore.chooseTarget(M31);
    framingStore.chooseTarget({ Name: 'broken', RA, Dec });
    assert.equal(framingStore.chosenTarget, null, `RA ${RA}, Dec ${Dec}`);
  }
  framingStore.chooseTarget(M31);
  framingStore.RAangle = NaN;
  assert.equal(framingStore.chosenTarget, null);
});

test('a target handed to the atlas replaces the one chosen before', (t) => {
  const { atlas, framingStore } = setup(t);
  framingStore.chooseTarget(M31);
  assert.equal(atlas.openAtlas(createAtlasTarget(M42)), true);
  assert.deepEqual(framingStore.chosenTarget, M42);
  assert.match(framingStore.RAangleString, /^5:35:17/);
  assert.equal(apiStore().showSkyAtlas, true);
});

test('a list of panels is no target until one of them is picked', (t) => {
  const { atlas, framingStore } = setup(t);
  framingStore.chooseTarget(M31);
  atlas.openAtlas({ name: 'Mosaic', panels: [createAtlasTarget(M42)] });
  assert.equal(framingStore.chosenTarget, null);
});

test('the target follows the framing, not the object it started from', (t) => {
  const { atlas, framingStore } = setup(t);
  framingStore.chooseTarget(M31);
  framingStore.RAangle = 11;
  framingStore.DECangle = 41.5;
  atlas.openFramingTarget();
  assert.deepEqual(framingStore.chosenTarget, { name: 'M 31', raDeg: 11, decDeg: 41.5 });
  assert.equal(framingStore.selectedItem['Common names'], 'Andromeda Galaxy');
});

test('editing a sequence target does not make it the chosen one', (t) => {
  const { atlas, framingStore } = setup(t);
  framingStore.chooseTarget(M31);
  const Target = `RA: 05:35:17; Dec: -5° 23' 28"; Epoch: J2000; Position Angle: 35`;
  assert.equal(atlas.editSequenceTarget({ Id: 'id_3', Name: 'M 42', Target }), true);
  assert.equal(framingStore.chosenTarget.name, 'M 31');
});

test('a new object from the search starts without the rotation and mosaic of the last', (t) => {
  const { atlas, framingStore } = setup(t);
  const before = { rotationAngle: 57, isMosaicMode: true, mosaicCols: 3, mosaicRows: 2 };
  framingStore.$patch(before);
  framingStore.chooseNewTarget(M31);
  atlas.openFramingTarget();
  assert.equal(apiStore().skyAtlasPlan.positionAngle, 0);
  assert.equal(apiStore().skyAtlasPlan.mosaic, null);

  // Handed over on purpose, from the favorites or the framing assistant, they come along.
  framingStore.$patch(before);
  atlas.openFramingTarget();
  assert.equal(apiStore().skyAtlasPlan.positionAngle, 57);
  assert.equal(apiStore().skyAtlasPlan.mosaic.columns, 3);
});
