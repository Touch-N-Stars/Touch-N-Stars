import assert from 'node:assert/strict';
import test from 'node:test';
import { ref, nextTick } from 'vue';
import { advanceIntervals, mountComposable } from '@/test-helpers/pollingTestEnv';
import { useOptimizerSession } from '../useOptimizerSession';

const fixture = (revision = 'a') => ({
  Active: true,
  Revision: revision,
  AutoFocusSavePath: '/runs',
  Values: { CurrentStep: 'SelectSource', IsReplay: true, RunCount: 1 },
  Commands: { StartCommand: { CanExecute: true } },
  SourcePaths: ['first'],
});

async function setup(t, api, list = async () => ({ DirectoryNames: ['first'] })) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const visible = ref(true);
  const { result, unmount } = mountComposable(() =>
    useOptimizerSession(
      visible,
      { optimizer: api, listAutoFocusDirectories: list },
      () => {},
      (key) => key
    )
  );
  t.after(unmount);
  await nextTick();
  await nextTick();
  return result;
}

test('a late poll cannot overwrite an edit and Start waits for the filter and command response', async (t) => {
  const poll = Promise.withResolvers();
  const edit = Promise.withResolvers();
  const start = Promise.withResolvers();
  const command = t.mock.fn(() => start.promise);
  const api = {
    getState: async () => fixture(),
    setProperty: () => edit.promise,
    runCommand: command,
  };
  const session = await setup(t, api);
  assert.equal(session.canStart.value, true);
  api.getState = () => poll.promise;
  await advanceIntervals(t, 1000);
  const saving = session.setProperty('TargetFilterName', 'R');
  session.runCommand('StartCommand');
  assert.equal(command.mock.callCount(), 0);
  edit.resolve(fixture('b'));
  await saving;
  poll.resolve(fixture());
  await nextTick();
  assert.equal(session.state.value.Revision, 'b');
  const starting = session.runCommand('StartCommand');
  assert.equal(session.canStart.value, false);
  assert.deepEqual(command.mock.calls[0].arguments, ['StartCommand', 'b']);
  start.resolve({ ...fixture('c'), CommandPending: true });
  await starting;
  assert.equal(session.canStart.value, false);
});

test('failed second Live request blocks Start until a refreshed snapshot confirms the reset', async (t) => {
  const original = fixture();
  original.SourcePaths.push('second');
  original.Values.RunCount = 2;
  const api = {
    getState: async () => original,
    setProperty: async (name) => {
      if (name === 'RunCount') return fixture();
      throw new Error('lost response');
    },
  };
  const session = await setup(t, api, async () => ({ DirectoryNames: ['first', 'second'] }));
  api.getState = async () => ({ Success: false });
  await session.setProperty('SourceMode', 'Live');
  assert.equal(session.canStart.value, false);
  assert.match(session.errorText.value, /lost response.*syncFailed/);
  api.getState = async () => fixture('reset');
  await advanceIntervals(t, 1000);
  assert.equal(session.canStart.value, true);
  assert.equal(session.state.value.Values.RunCount, 1);
  assert.equal(session.errorText.value, 'lost response');
});

test('list errors are retryable, and a delayed list cannot replace the new save folder', async (t) => {
  const api = { getState: async () => fixture() };
  const old = Promise.withResolvers();
  let calls = 0;
  const session = await setup(t, api, async () => {
    calls++;
    if (calls === 1) return { Success: false };
    if (calls === 2) return old.promise;
    return { DirectoryNames: ['new'] };
  });
  assert.equal(session.runListFailed.value, true);
  const retry = session.loadSavedRuns();
  api.getState = async () => ({ ...fixture('new'), AutoFocusSavePath: '/new' });
  await advanceIntervals(t, 1000);
  await nextTick();
  old.resolve({ DirectoryNames: ['old'] });
  await retry;
  assert.deepEqual(session.savedRuns.value, ['new']);
  assert.equal(session.runListFailed.value, false);
  api.getState = async () => {
    throw new Error('offline');
  };
  await advanceIntervals(t, 1000);
  assert.equal(session.editReset.value, 0);
  assert.equal(session.errorText.value, 'offline');
});
