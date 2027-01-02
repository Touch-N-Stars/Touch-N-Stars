// Two real components in states that are rare: the dialog of the profiles while the rig refuses, and
// the open grid of the image history when its places come to mean other images.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRig, loadComponent, openApp, stores } from './realApp.js';

globalThis.IntersectionObserver = class {
  observe() {}
  disconnect() {}
};
const Dialog = await loadComponent('@/components/profil/ProfilManagementModal.vue');
const Grid = await loadComponent('@/components/imageHistory/SequenceImageHistory.vue');
const { default: apiService } = await import('@/services/apiService');

const PROFILES = [
  { Id: '1', Name: 'Refractor', IsActive: true },
  { Id: '2', Name: 'Newton', IsActive: false },
];

const DEVICES = ['mount', 'camera', 'filter', 'focuser', 'rotator', 'guider', 'weather'];
DEVICES.push('safety', 'flatdevice', 'dome', 'switch');

async function openDialog(t, answer, { isConnected = false } = {}) {
  const app = await openApp(t, addRig('a'), { mode: 'v3' });
  await app.wait(5000);
  t.mock.method(apiService, 'profileAction', async () => ({ Success: true, Response: PROFILES }));
  const switched = t.mock.method(apiService, 'profileSwitch', async () => answer);
  if (!isConnected) for (const name of DEVICES) stores.api[`${name}Info`] = { Connected: false };
  const renamed = t.mock.method(apiService, 'profileChangeValue', async () => ({ Success: true }));
  const shown = [];
  t.mock.method(stores.toasts, 'showToast', (toast) => shown.push(toast));
  await app.show({ ...Dialog, props: { show: { type: Boolean, default: true } } });
  await app.settle();
  const dialog = app.pageState();
  await dialog.fetchProfiles();
  dialog.startRename(PROFILES[1]);
  dialog.renameValue = 'Newton 200';
  await dialog.handleRenameConfirm();
  const calls = ({ mock }) => mock.calls.map(({ arguments: values }) => values);
  return { renamed: calls(renamed), switched: calls(switched), shown };
}

test('renaming a profile that could not be made active: the active one keeps its name', async (t) => {
  const refusal = { Success: false, StatusCode: 409, Error: 'A sequence is running' };
  const { renamed, shown } = await openDialog(t, refusal);
  assert.deepEqual(renamed, []);
  assert.deepEqual(
    shown.map(({ message }) => message),
    ['A sequence is running']
  );
});

test('nobody knows whether it is active: nothing is renamed either', async (t) => {
  const { renamed, shown } = await openDialog(t, { Success: false, StatusCode: 499 });
  assert.deepEqual([renamed, shown], [[], []]);
});

test('after renaming another profile the one of before is active again', async (t) => {
  const { renamed, switched } = await openDialog(t, { Success: true, Response: '' });
  assert.deepEqual(renamed, [['Name', 'Newton 200']]);
  assert.deepEqual(switched, [['2'], ['1']]);
});

test('with a device connected another profile is not renamed, as that would switch to it', async (t) => {
  const answer = { Success: true, Response: '' };
  const { renamed, switched } = await openDialog(t, answer, { isConnected: true });
  assert.deepEqual([renamed, switched], [[], []]);
});

test('the grid is open when the places change: no picture, selection or name of before', async (t) => {
  const app = await openApp(t, addRig('a'), { mode: 'legacy' });
  await app.wait(5000);
  const { api, images, sequence } = stores;
  const pictures = { 0: 'one', 1: 'two' };
  t.mock.method(images, 'getCachedThumbnail', async (place) => `blob:${pictures[place]}`);
  const entry = (number) => ({
    Date: `2026-12-25T21:0${number}:00Z`,
    ImageType: 'LIGHT',
    TargetName: `M ${number}`,
  });
  api.imageHistoryInfo = [entry(1), entry(2)];
  await app.show(Grid);
  await app.settle();
  const grid = app.pageState();
  const shown = () =>
    grid.visibleImages.map(({ index, data, stats }) => [index, data, stats.TargetName]);
  assert.deepEqual(shown(), [
    [1, 'blob:two', 'M 2'],
    [0, 'blob:one', 'M 1'],
  ]);
  grid.enterSelectionMode(1);
  grid.viewerIndex = 1;

  Object.assign(pictures, { 0: 'two', 1: 'three' });
  images.forgetHistoryPictures();
  sequence.clearImageTargetNames();
  api.imageHistoryInfo = [entry(2), entry(3)];
  await app.settle();
  assert.deepEqual(shown(), [
    [1, 'blob:three', 'M 3'],
    [0, 'blob:two', 'M 2'],
  ]);
  assert.deepEqual([grid.selectedIndices.size, grid.viewerIndex], [0, null]);
});
