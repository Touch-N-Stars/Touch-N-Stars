// The commands of the mount and of the sequence: what the rig gets, what the callers wait for, and
// that a stop waits for nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../../test-helpers/fakeRig.js';
import {
  checkCommands,
  failed,
  job,
  noAnswer,
  settings,
  setup,
  started,
  store,
  watch,
} from './commandRig.js';

const { default: apiService } = await import('@/services/apiService');
const { default: liveState } = await import('../liveState.js');
const { useSequenceStore } = await import('@/store/sequenceStore');

const M42 = [83.8221, -5.3911];
const slew = (...more) => apiService.slewAndCenter(...M42, ...more);
const ok = (data) => ({ status: 200, data });

const COMMANDS = [
  ['mount.slew', () => slew(), 'mount.slew'],
  ['mount.slew.center', () => slew(true), 'mount.slew'],
  ['mount.slew.rotate', () => slew(true, true, 45.5), 'mount.slew'],
  // The old way rotates only with a centering, too.
  ['mount.slew.rotate', () => slew(false, true, '45.5'), 'mount.slew'],
  ['mount.stop', () => apiService.slewStop()],
  ['mount.park', () => apiService.mountAction('park')],
  ['mount.home', () => apiService.mountAction('home')],
  ['mount.unpark', () => apiService.mountAction('unpark'), 'mount.unpark'],
  ['mount.tracking', () => apiService.setTrackingMode(0)],
  ['mount.setParkPosition', () => apiService.mountAction('set-park-position')],
  ['mount.sync', () => apiService.mountAction(`sync?ra=${M42[0]}&dec=${M42[1]}`)],
  ['sequence.start', () => apiService.sequenceAction('start')],
  ['sequence.stop', () => apiService.sequenceAction('stop'), 'sequence.stop'],
  ['sequence.reset', () => apiService.sequenceAction('reset')],
  ['sequence.skip', () => apiService.sequenceSkipCurrentItem()],
  ['sequence.load', () => apiService.sequenceAction('load?sequenceName=Winter%5CRosette')],
  ['sequence.available', () => apiService.sequenceAction('list-available')],
  ['sequence.target', () => apiService.sequnceTargetSet('M 42', ...M42, 45.5, 0)],
];

test('every command has the address, the method and the body of the contract', (t) =>
  checkCommands(t, COMMANDS));

test('the tracking modes go by their name', async (t) => {
  const rig = setup(t, { onRequest: () => ok({}) });
  for (const mode of [0, 1, 2, 3, 4]) await apiService.setTrackingMode(mode);
  assert.deepEqual(
    rig.requests.map(({ body }) => body.mode),
    ['Sidereal', 'Lunar', 'Solar', 'King', 'Stopped']
  );
});

test('an angle is brought into the range, a declination is not', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  apiService.slewAndCenter(-10, 95, true, true, 370);
  apiService.slewAndCenter('365.5', '-5');
  apiService.slewAndCenter(360, 0);
  await settle();
  const sent = rig.requests.map(({ body }) => body);
  assert.deepEqual(
    [sent[0].rightAscension, sent[0].declination, sent[0].positionAngle],
    [350, 95, 10]
  );
  assert.deepEqual([sent[1].rightAscension, sent[1].declination], [5.5, -5]);
  assert.equal(sent[2].rightAscension, 0);
  assert.equal('positionAngle' in sent[1], false);
});

test('a stop goes out at once while a slew, its start and another stop are under way', async (t) => {
  const open = [];
  const rig = setup(t, { onRequest: () => new Promise((resolve) => open.push(resolve)) });
  const slewing = watch(slew(true));
  const first = watch(apiService.slewStop());
  const second = watch(apiService.slewStop());
  assert.deepEqual(rig.paths(), [
    'POST /api/v3/mount/slew',
    'POST /api/v3/mount/stop',
    'POST /api/v3/mount/stop',
  ]);
  open[0](started);
  rig.jobs(job('mount.slew'));
  await settle();
  assert.equal(slewing.isOpen, true);
  rig.jobs(job('mount.slew', 'canceled'));
  open[1](ok({}));
  open[2](ok({}));
  await settle();
  assert.equal(first.value.Success && second.value.Success, true);
  // Somebody wanted it: no failure to show
  assert.equal(slewing.value.StatusCode, 499);
  assert.deepEqual(rig.shown, []);
});

test('a stop that was not confirmed is a failure', async (t) => {
  const code = 'mount.stopNotConfirmed';
  setup(t, { onRequest: () => ({ status: 500, data: { code, message: 'it still moves' } }) });
  const result = await apiService.slewStop();
  assert.deepEqual([result.Success, result.ErrorCode], [false, code]);
  assert.ok(result.Error);
});

test('a slew that failed or was refused says why, and is sent once', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const slewing = watch(slew(true));
  await settle();
  rig.jobs(failed('mount.slew', 'mount.solveFailed', 'no stars'));
  await settle();
  assert.deepEqual([slewing.value.Success, slewing.value.Error], [false, 'no stars']);
  rig.jobs();
  rig.onRequest = () => ({ status: 409, data: { code: 'mount.busy', message: 'a park' } });
  assert.equal((await slew()).ErrorCode, 'mount.busy');
  rig.onRequest = () => {
    throw noAnswer();
  };
  assert.equal((await slew()).Success, false);
  await rig.wait(20000);
  assert.equal(rig.requests.length, 3);
});

test('the rig is changed during a slew: the waiting ends, nothing is sent to the new one', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  const slewing = watch(slew());
  await settle();
  settings.connection.ip += 'x';
  liveState.forget();
  await rig.wait(4000);
  assert.equal(slewing.value?.StatusCode, 499);
  assert.deepEqual(rig.paths(), ['POST /api/v3/mount/slew']);
});

test('what follows an unpark or the end of a sequence waits until it is over', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  for (const [type, send] of [
    ['mount.unpark', () => apiService.mountAction('unpark')],
    ['sequence.stop', () => apiService.sequenceAction('stop')],
  ]) {
    const sending = watch(send());
    await settle();
    assert.equal(sending.isOpen, true, type);
    rig.jobs(failed(type, `${type.split('.')[0]}.failed`, 'the reason'));
    await settle();
    assert.equal(sending.value.Error, 'the reason', type);
    rig.jobs();
  }
});

test('an unpark waits for the end of the parking once the mount is parked, and is sent once', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  store.mountInfo = { ...store.mountInfo, AtPark: true };
  t.after(() => (store.mountInfo = { ...store.mountInfo, AtPark: false }));
  rig.jobs(job('mount.park'));
  apiService.mountAction('unpark');
  await settle();
  assert.deepEqual(rig.paths(), []);
  rig.jobs(job('mount.park', 'succeeded'));
  await settle();
  assert.deepEqual(rig.paths(), ['POST /api/v3/mount/unpark']);
});

test('while the mount is still on its way to the park position the rig refuses the unpark', async (t) => {
  const rig = setup(t, { onRequest: () => started });
  rig.jobs(job('mount.park'));
  apiService.mountAction('unpark');
  await settle();
  assert.deepEqual(rig.paths(), ['POST /api/v3/mount/unpark']);
});

test('a sequence is loaded by its content, as text or as an object', async (t) => {
  const rig = setup(t, { onRequest: () => ok({}) });
  const content = { $id: '1', Name: 'Test' };
  await apiService.sequenceLoadJson(JSON.stringify(content));
  await apiService.sequenceLoadJson(content);
  await apiService.sequenceSkipToEnd();
  const bodies = rig.requests.map(({ body }) => body);
  assert.deepEqual([bodies[0].content, bodies[1].content], [content, content]);
  assert.equal(bodies[2].to, 'end');
});

test('the content of the sequence comes from the plugin', async (t) => {
  const tree = [{ Id: 'id_1', Name: 'Targets', Items: [] }];
  const rig = setup(t);
  rig.oldAnswer = tree;
  for (const action of ['json', 'state']) {
    const { Success, Response } = await apiService.sequenceAction(action);
    assert.deepEqual([Success, Response], [true, tree]);
  }
  assert.deepEqual(rig.old, ['/api/sequence/current', '/api/sequence/current']);
  // None is loaded: that is an answer, not a failure.
  rig.oldAnswer = { Success: false, StatusCode: 400, Error: 'No sequence loaded' };
  assert.deepEqual((await apiService.sequenceAction('json')).Response, []);
  rig.oldAnswer = { Success: false, StatusCode: 500, Error: 'broken' };
  const { Success, Error } = await apiService.sequenceAction('json');
  assert.deepEqual([Success, Error], [false, 'broken']);
});

for (const command of ['park', 'home']) {
  test(`${command}: the answer comes at once, a failure later is told`, async (t) => {
    const rig = setup(t, { onRequest: () => started });
    assert.equal((await apiService.mountAction(command)).Success, true);
    rig.jobs(job(`mount.${command}`));
    await settle();
    assert.equal(rig.shown.length, 0);
    rig.jobs(failed(`mount.${command}`, 'mount.notReached', 'The mount stands elsewhere'));
    await settle();
    assert.equal(rig.shown.length, 1);
  });
}

test('a second stop of the sequence replaces the first: both wait for the end, no error', async (t) => {
  let count = 0;
  const rig = setup(t, {
    onRequest: () => ({ status: 202, data: { jobId: `stop${++count}` } }),
  });
  const stopJob = (number, state) => ({ id: `stop${number}`, type: 'sequence.stop', state });
  const sequence = useSequenceStore();
  sequence.setSequenceRunning(true);
  const first = watch(apiService.sequenceAction('stop'));
  await settle();
  rig.jobs(stopJob(1, 'running'));
  const second = watch(sequence.stopSequence());
  await settle();
  rig.jobs(stopJob(1, 'canceled'), stopJob(2, 'running'));
  await settle();
  assert.deepEqual([first.isOpen, second.isOpen], [true, true]);
  rig.jobs(stopJob(1, 'canceled'), stopJob(2, 'succeeded'));
  await settle();
  assert.equal(first.value.Success, true);
  assert.equal(second.isOpen, false);
  assert.equal(sequence.sequenceRunning, false);
  assert.deepEqual(rig.shown, []);
  assert.equal(count, 2);
});

test('a start that was stopped before it ran is no failure', async (t) => {
  const rig = setup(t, {
    onRequest: () => ({
      status: 409,
      data: { code: 'sequence.startCanceled', message: 'A stop came first' },
    }),
  });
  const { Success, StatusCode } = await apiService.sequenceAction('start');
  assert.deepEqual([Success, StatusCode], [false, 499]);
  assert.deepEqual(rig.shown, []);
});
