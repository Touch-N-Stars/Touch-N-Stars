import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, settle } from '../../../test-helpers/fakeRig.js';
import { JOB, setup, watch } from './commandRig.js';

const { default: liveState } = await import('../liveState.js');
const { cancelCopy, copyToDrive, ejectDrive, readPending } = await import('../storageCommands.js');
const { thumbnailUrl, transferFiles } = await import('../fileCommands.js');
const { useStorageStore } = await import('@/store/storageStore');

const DRIVE = 'b1f0c2d4e6a8-1';
const topic = (name) => fixture(`topics/${name}.json`);
const store = () => useStorageStore();

test('the drives and the copy are taken over and go with the rig', (t) => {
  const rig = setup(t, { topics: { storage: topic('storage.ready') } });
  assert.deepEqual(
    store().readyDrives.map(({ name }) => name),
    ['ASTRO']
  );
  assert.equal(store().offersFiles, true);
  rig.jobs(...topic('jobs.storage.copy'));
  assert.equal(store().copy.progress.files, 12);

  for (const state of ['none', 'preparing', 'readOnly', 'unreadable', 'ejected']) {
    liveState.change('storage', topic(`storage.${state}`));
    assert.deepEqual(store().drives, topic(`storage.${state}`).drives, state);
    assert.deepEqual(store().readyDrives, [], state);
  }

  // Unknown is not "none": nothing is offered.
  liveState.change('storage', topic('storage.error'));
  assert.equal(store().drives, null);
  assert.equal(store().offersFiles, false);
  assert.ok(store().copy);

  liveState.forget();
  assert.deepEqual([store().drives, store().copy, store().lastCopy], [null, null, null]);
});

test('an older plugin has no drives', (t) => {
  setup(t);
  assert.equal(store().offersFiles, false);
});

test('while only the socket is down the drives stay', (t) => {
  setup(t, { topics: { storage: topic('storage.ready') } });
  liveState.suspend();
  assert.equal(store().readyDrives.length, 1);
});

test('the result of a copy is shown until the drive is gone or the user has read it', (t) => {
  const rig = setup(t, { topics: { storage: topic('storage.ready') } });
  rig.jobs(...topic('jobs.storage.copied'));
  liveState.change('storage', topic('storage.ejected'));
  assert.equal(store().shownCopy.result.files, 140);
  assert.equal(store().lastCopyDrive, DRIVE);
  liveState.change('storage', topic('storage.none'));
  assert.equal(store().shownCopy, null);
});

test('where the drive disappears when it is ejected the result stays', (t) => {
  const rig = setup(t, { topics: { storage: topic('storage.ready') } });
  // Another job than in the test before: what the user has read stays read.
  rig.jobs({ ...topic('jobs.storage.copied')[0], id: 'b1f0c2d4e6a8-7' });
  liveState.change('storage', topic('storage.none'));
  assert.equal(store().shownCopy.result.ejected, true);
  store().dismissCopy();
  assert.equal(store().shownCopy, null);
});

test('nothing says "unplug it" while another drive is in use', (t) => {
  const rig = setup(t, { topics: { storage: topic('storage.none') } });
  const done = { ...topic('jobs.storage.copied')[0], id: 'b1f0c2d4e6a8-8' };
  rig.jobs(done);
  assert.equal(store().isDoneWithoutDrive, true);
  const again = topic('storage.ready');
  again.drives[0].id = 'b1f0c2d4e6a8-2';
  liveState.change('storage', again);
  assert.equal(store().isDoneWithoutDrive, false);
  liveState.change('storage', topic('storage.none'));
  rig.jobs(done, { ...topic('jobs.storage.copy')[0], id: 'b1f0c2d4e6a8-9' });
  assert.equal(store().isDoneWithoutDrive, false);
});

test('a copy that failed while the app was closed is shown until it was read', (t) => {
  const rig = setup(t, { topics: { storage: topic('storage.ready') } });
  const error = fixture('errors/storage.notFound.json');
  const id = 'b1f0c2d4e6a8-10';
  rig.jobs({ ...topic('jobs.storage.copy')[0], id, progress: undefined, state: 'failed', error });
  assert.equal(store().unassignedFailure.id, id);
  store().dismissCopy();
  assert.equal(store().unassignedFailure, null);
});

test('a copy that failed still belongs to its drive, and everybody is told', (t) => {
  const rig = setup(t, { topics: { storage: topic('storage.ready') } });
  const [running] = topic('jobs.storage.copy');
  rig.jobs(running);
  const error = fixture('errors/storage.notFound.json');
  rig.jobs({ ...running, progress: undefined, state: 'failed', error });
  assert.equal(store().lastCopyDrive, DRIVE);
  assert.equal(store().copy, null);
  assert.equal(rig.shown.length, 1);
  assert.doesNotMatch(rig.shown[0].message, /no such drive/);
});

test('the commands are sent as the contract says', async (t) => {
  let answer;
  const rig = setup(t, { onRequest: () => answer });
  const { paths } = fixture('commands/storage.copySelection.json').body;
  const transfer = fixture('commands/files.move.json').body;
  const commands = [
    ['storage.pending', () => readPending(DRIVE)],
    ['storage.copy', () => copyToDrive(DRIVE, { eject: true })],
    ['storage.copySelection', () => copyToDrive(DRIVE, { paths })],
    ['storage.eject', () => ejectDrive(DRIVE), 'storage.eject'],
    [
      'files.copy',
      () => transferFiles(transfer.paths, transfer.target, false),
      'files.copy',
      { done: 2, failed: 0 },
    ],
    [
      'files.move',
      () => transferFiles(transfer.paths, transfer.target, true),
      'files.move',
      { done: 1, failed: 1 },
    ],
  ];
  for (const [name, send, waitsFor, result] of commands) {
    const { method, path, body, status, answer: data } = fixture(`commands/${name}.json`);
    answer = { status, data };
    const sending = watch(send());
    await settle();
    const sent = rig.requests.pop();
    assert.deepEqual([sent.method, sent.path], [method, path], name);
    assert.deepEqual({ ...sent.body, requestId: '' }, { ...body, requestId: '' }, name);
    assert.equal(sending.isOpen, Boolean(waitsFor), name);
    if (waitsFor) {
      rig.jobs({ id: JOB, type: waitsFor, state: 'succeeded', result });
      await settle();
      assert.deepEqual(sending.value, result ?? {}, name);
      rig.jobs();
    } else {
      assert.deepEqual(sending.value, data, name);
      rig.jobs({ id: JOB, type: name, state: 'succeeded' });
      rig.jobs();
    }
  }
});

test('a copy that ran before the app was opened can be canceled', async (t) => {
  const rig = setup(t, { onRequest: () => ({ status: 200, data: {} }) });
  rig.jobs(...topic('jobs.storage.copy'));
  await cancelCopy();
  assert.deepEqual(rig.paths(), [`DELETE /api/v3/jobs/${JOB}`]);
});

test('a refused command throws with its code and is not repeated', async (t) => {
  const data = fixture('errors/storage.busy.json');
  const rig = setup(t, { onRequest: () => ({ status: 409, data }) });
  await assert.rejects(copyToDrive(DRIVE), { code: 'storage.busy', status: 409 });
  assert.equal(rig.requests.length, 1);
});

test('the address of a thumbnail changes with the file', (t) => {
  setup(t);
  const file = { path: '/home/pi/Müller #1.fits', lastModified: '2026-12-25T21:30:00Z', size: 5 };
  const url = new URL(thumbnailUrl(file));
  assert.equal(url.pathname, '/api/v3/files/thumbnail');
  assert.equal(url.searchParams.get('path'), file.path);
  assert.notEqual(thumbnailUrl({ ...file, size: 6 }), url.href);
});
