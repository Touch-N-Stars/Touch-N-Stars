// How the PINS screens react when the daemon refuses or loses a request. The daemon client
// rejects (see services/pinsDaemonHttp.js), so these stubs reject the way it does.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  installBrowserGlobals,
  freshPinia,
  lastSocket,
  resetSockets,
} from '../../../../test-helpers/browserEnv.js';

installBrowserGlobals();
freshPinia();

const { default: apiPinsService } = await import('@/services/apiPinsService');
const { installIndiDriver } = await import('../installIndiDriver.js');
const { usePinsUpdates } = await import('../usePinsUpdates.js');
const { usePinsJobRunner } = await import('../usePinsJobRunner.js');
const { useSettingsStore } = await import('@/store/settingsStore');

useSettingsStore().connection.ip = '10.0.0.25';

const translate = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key);

function httpError(status, detail = '') {
  return Object.assign(new Error(detail ? `${detail} (HTTP ${status})` : `HTTP ${status}`), {
    response: { status, data: { detail } },
  });
}

function stub(t, name, implementation) {
  const original = apiPinsService[name];
  apiPinsService[name] = implementation;
  t.after(() => (apiPinsService[name] = original));
}

const driver = { packageName: 'indi-foo', type: 'telescope', label: 'Foo' };
const packageList = { packages: [{ name: 'indi-foo', assetName: 'indi-foo.deb' }] };

test('installIndiDriver: no internet while listing packages is reported, not thrown', async (t) => {
  stub(t, 'getPinsIndi3rdpartyPackages', async () => {
    throw httpError(502, 'release server unreachable');
  });
  assert.equal(await installIndiDriver(driver), 'noInternet');
});

test('installIndiDriver: no internet when starting the install is reported', async (t) => {
  stub(t, 'getPinsIndi3rdpartyPackages', async () => packageList);
  stub(t, 'installPinsIndi3rdparty', async () => {
    throw httpError(502);
  });
  assert.equal(await installIndiDriver(driver), 'noInternet');
});

test('installIndiDriver: a refused install throws instead of claiming success', async (t) => {
  stub(t, 'getPinsIndi3rdpartyPackages', async () => packageList);
  stub(t, 'installPinsIndi3rdparty', async () => {
    throw httpError(409, 'another install is running');
  });
  await assert.rejects(installIndiDriver(driver), /another install is running/);
});

test('a failed update check shows an error, not "no updates available"', async (t) => {
  const logs = [];
  const runner = { appendLog: (line) => logs.push(line), getIp: () => '10.0.0.25' };
  const updates = usePinsUpdates({ t: translate, runner });

  stub(t, 'getPinsUpdatesCheck', async () => {
    throw httpError(502, 'mirror unreachable');
  });
  await updates.checkUpdates();
  assert.match(updates.updatesCheckError.value, /mirror unreachable/);
  assert.equal(updates.updatesCheckResult.value, null);
  assert.equal(updates.availableUpdatePackages.value.length, 0);

  stub(t, 'getPinsUpdatesCheck', async () => ({
    packages: [{ name: 'pins', updateAvailable: true }],
  }));
  await updates.checkUpdates();
  assert.equal(updates.updatesCheckError.value, '');
  assert.deepEqual(
    updates.availableUpdatePackages.value.map((pkg) => pkg.name),
    ['pins']
  );
});

function startJob(t, jobAnswers) {
  resetSockets();
  const answers = [...jobAnswers];
  stub(t, 'getPinsDaemonJob', async () => {
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next instanceof Error) throw next;
    return next;
  });
  const runner = usePinsJobRunner({ t: translate, jobPollIntervalMs: 5 });
  runner.status.value = 'Running';
  let settled = 0;
  runner.followJobLog('10.0.0.25', 'job-1', { onSettled: () => (settled += 1) });
  return { runner, settled: () => settled };
}

async function waitFor(condition) {
  for (let i = 0; i < 200 && !condition(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test('the job log closing while the job still runs follows it to success', async (t) => {
  const job = startJob(t, [{ status: 'running' }, { status: 'success', exitCode: 0 }]);
  lastSocket().emitClose(1006);
  await waitFor(() => job.settled() > 0);

  assert.equal(job.runner.status.value, 'Success');
  assert.equal(job.settled(), 1, 'the caller re-reads its state once the job ended');
});

test('a failed job is reported with its exit code and generic wording', async (t) => {
  const job = startJob(t, [{ status: 'failed', exitCode: 3 }]);
  lastSocket().emitClose(1000);
  await waitFor(() => job.settled() > 0);

  assert.equal(job.runner.status.value, 'Failed');
  const logs = job.runner.pinsStore.terminalLogs.join('\n');
  assert.match(logs, /plugins\.pins\.logs\.jobFailed \{"exitCode":3\}/);
  assert.doesNotMatch(logs, /upgradeFailed/);
});

test('a job the daemon lost leaves the result open instead of claiming failure', async (t) => {
  const job = startJob(t, [httpError(404, 'Job not found')]);
  lastSocket().emitClose(1000);
  await waitFor(() => job.settled() > 0);

  assert.notEqual(job.runner.status.value, 'Failed');
  assert.notEqual(job.runner.status.value, 'Success');
  assert.equal(job.settled(), 1);
});

test('installIndiDriver: searches for drivers after the install, with or without a type', async (t) => {
  const payloads = [];
  let rescans = 0;
  stub(t, 'getPinsIndi3rdpartyPackages', async () => packageList);
  stub(t, 'installPinsIndi3rdparty', async (payload) => {
    payloads.push(payload);
    return {};
  });
  stub(t, 'rescanINDIDrivers', async () => {
    rescans += 1;
    return false; // an older plugin; the install still counts
  });
  assert.equal(await installIndiDriver(driver), 'installed');
  assert.equal(await installIndiDriver({ packageName: 'indi-foo' }), 'installed');
  assert.deepEqual(payloads, [
    { assetName: 'indi-foo.deb', type: 'telescope', label: 'Foo' },
    { assetName: 'indi-foo.deb' },
  ]);
  assert.equal(rescans, 2);
});
