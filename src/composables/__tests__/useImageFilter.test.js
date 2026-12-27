import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { useImageFilter } = await import('@/composables/useImageFilter');

const image = (Filter, day, ImageType = 'LIGHT', TargetName = 'M31') => ({
  Filter,
  ImageType,
  TargetName,
  Date: `2026-12-${day}T22:00:00`,
});
const NOTHING = {
  selectedTarget: null,
  selectedFilter: null,
  selectedNight: null,
  selectedImageType: null,
};

/** What is left of the stored choice once the list is there, and how many pictures it shows. */
function open(images, stored) {
  freshPinia();
  apiStore().imageHistoryInfo = images;
  Object.assign(useSettingsStore().monitorViewSetting.imageFilter, NOTHING, stored);
  const { filter, filteredImages, dropStaleSelections } = useImageFilter();
  dropStaleSelections();
  return [{ ...filter.value }, filteredImages.value.length];
}

test('a stored choice no picture has any more goes back to all', () => {
  const images = [image('L', '25'), image('R', '26')];
  for (const stale of [
    { selectedFilter: 'HA' },
    { selectedNight: '2026-12-01' },
    { selectedTarget: 'M42' },
    { selectedImageType: 'DARK' },
  ]) {
    assert.deepEqual(open(images, stale), [NOTHING, 2]);
    assert.deepEqual(open(images, { ...stale, selectedImageType: 'LIGHT' })[1], 2);
  }
});

test('a choice that fits is kept, also beside a stale one', () => {
  const images = [image('L', '25'), image('R', '26')];
  assert.deepEqual(open(images, { selectedFilter: 'L', selectedNight: '2026-12-01' }), [
    { ...NOTHING, selectedFilter: 'L' },
    1,
  ]);
  assert.deepEqual(open(images, { selectedFilter: 'HA', selectedNight: '2026-12-26' }), [
    { ...NOTHING, selectedNight: '2026-12-26' },
    1,
  ]);
});

test('a filter the chosen type does not have is not offered and not kept', () => {
  const images = [image('L', '25'), image('R', '25', 'FLAT')];
  assert.deepEqual(open(images, { selectedFilter: 'L', selectedImageType: 'FLAT' }), [
    { ...NOTHING, selectedImageType: 'FLAT' },
    1,
  ]);
});

test('without pictures the choice waits for them', () => {
  const stored = { selectedFilter: 'HA' };
  for (const images of [null, []]) {
    assert.deepEqual(open(images, stored), [{ ...NOTHING, ...stored }, 0]);
  }
});
