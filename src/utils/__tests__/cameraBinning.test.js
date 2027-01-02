import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals } from '../../test-helpers/browserEnv.js';
import { apiFailure } from '../../test-helpers/apiFailure.js';

installBrowserGlobals();

const { default: apiService } = await import('@/services/apiService');
const { default: liveState } = await import('@/services/rig/liveState');
const { setCameraBinning } = await import('@/utils/cameraBinning');

test('over v3 the plugin waits for the driver, so the command is sent once', async (t) => {
  t.mock.method(liveState, 'takesCommands', () => true);
  const info = t.mock.method(apiService, 'cameraAction', async () => ({ Success: true }));
  const answers = [{ Success: true }, apiFailure(500, { Error: 'The driver stays at 1x3' })];
  const command = t.mock.method(apiService, 'setBinningMode', async () => answers.shift());
  assert.equal((await setCameraBinning('2x2')).Success, true);
  assert.equal((await setCameraBinning('3x3')).Error, 'The driver stays at 1x3');
  assert.equal(command.mock.callCount(), 2);
  assert.equal(info.mock.callCount(), 0);
});
