import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserGlobals, freshPinia } from '../../test-helpers/browserEnv.js';

installBrowserGlobals();

// Import AFTER the globals exist: the stores' transitive imports touch
// browser APIs at module load.
const { useSequenceV2Store } = await import('@/store/sequenceV2Store');
const { useSequenceStore } = await import('@/store/sequenceStore');
const { useFramingStore } = await import('@/store/framingStore');
const { apiStore } = await import('@/store/store');
const { useSettingsStore } = await import('@/store/settingsStore');
const { default: apiService } = await import('@/services/apiService');
const { apiFailure, apiNetworkFailure } = await import('../../test-helpers/apiFailure.js');
const { dsoTargetFingerprint, dsoContainerPositionAngle } = await import('@/utils/sequenceTargets');

const DSO = 'NINA.Sequencer.Container.DeepSkyObjectContainer';
const M31 = `RA: 00:42:44; Dec: 41° 16' 09"; Position Angle: 35`;
const LMC = `RA: 05:23:34; Dec: -69° 45' 22"; Position Angle: 0`;
const EDITED = { raDeg: 11, decDeg: 41.5, rotation: 90 };

const dso = (id, name, target, status = 'CREATED') => ({
  Id: id,
  Name: name,
  FullTypeName: DSO,
  Status: status,
  Target: target,
  Items: [{ Id: `${id}-exposure`, Status: 'CREATED' }],
});
const tree = (...targets) => [{ Id: 'targets', Items: targets }];

// The held tree is what the app loaded before the edit, `current` what NINA has when it is applied.
function setup(t, current, { answer = { Success: true } } = {}) {
  freshPinia();
  const store = useSequenceV2Store();
  store.data = tree(dso('id_3', 'M31', M31), dso('id_4', 'LMC', LMC));
  store.refresh = async () => {};
  const app = apiStore();
  app.isBackendReachable = true;
  app.showSkyAtlas = true;
  const calls = [];
  t.mock.method(apiService, 'fetchSequenceCurrent', async () => current);
  t.mock.method(apiService, 'sequnceTargetSet', async (...args) => {
    calls.push(args);
    return answer;
  });
  const edit = (index) => {
    const container = tree(dso('id_3', 'M31', M31), dso('id_4', 'LMC', LMC))[0].Items[index];
    app.skyAtlasPlan = {
      edit: { id: container.Id, fingerprint: dsoTargetFingerprint(container) },
    };
    return app.skyAtlasPlan.edit;
  };
  return { store, calls, edit };
}

test('writes only the target the edit was opened for, with its own name', async (t) => {
  const { store, calls, edit } = setup(t, tree(dso('id_3', 'M31', M31), dso('id_4', 'LMC', LMC)));

  assert.deepEqual(await store.applyDsoTargetEdit(edit(1), EDITED), { ok: true });
  assert.deepEqual(calls, [['LMC', 11, 41.5, 90, 1]]);
});

test('finds the target again after others were added or removed in front of it', async (t) => {
  const { store, calls, edit } = setup(t, tree(dso('id_4', 'LMC', LMC)));

  assert.deepEqual(await store.applyDsoTargetEdit(edit(1), EDITED), { ok: true });
  assert.equal(calls[0].at(-1), 0);
});

test('hands over a rotation of 0', async (t) => {
  const { store, calls, edit } = setup(t, tree(dso('id_3', 'M31', M31)));

  await store.applyDsoTargetEdit(edit(0), { ...EDITED, rotation: 0 });
  assert.equal(calls[0][3], 0);
});

test('writes nothing when the target is gone', async (t) => {
  const { store, calls, edit } = setup(t, tree(dso('id_4', 'LMC', LMC)));

  const result = await store.applyDsoTargetEdit(edit(0), EDITED);
  assert.equal(result.ok, false);
  assert.match(result.error, /no longer exists/);
  assert.deepEqual(calls, []);
});

test('writes nothing when another sequence reuses the Id', async (t) => {
  const { store, calls, edit } = setup(t, tree(dso('id_3', 'NGC 7000', LMC)));

  const result = await store.applyDsoTargetEdit(edit(0), EDITED);
  assert.equal(result.ok, false);
  assert.match(result.error, /changed in the meantime/);
  assert.deepEqual(calls, []);
});

test('counts a retry as done when the first try has arrived after all', async (t) => {
  const written = `RA: 00:44:00; Dec: 41° 30' 00"; Position Angle: 90`;
  const { store, calls, edit } = setup(t, tree(dso('id_3', 'M31', written)));

  assert.deepEqual(await store.applyDsoTargetEdit(edit(0), EDITED), { ok: true });
  assert.deepEqual(calls, []);
});

test('leaves a running target and locked controls alone', async (t) => {
  const { store, calls, edit } = setup(t, tree(dso('id_3', 'M31', M31, 'RUNNING')));

  assert.deepEqual(await store.applyDsoTargetEdit(edit(0), EDITED), { ok: false, locked: true });
  useSequenceStore().sequenceControlsLocked = true;
  assert.deepEqual(await store.applyDsoTargetEdit(edit(0), EDITED), { ok: false, locked: true });
  assert.deepEqual(calls, []);
});

test('does not write from the old tree when the sequence cannot be read', async (t) => {
  const { store, calls, edit } = setup(t, apiNetworkFailure());

  const unreadable = await store.applyDsoTargetEdit(edit(0), EDITED);
  assert.match(unreadable.error, /could not be saved/);
  apiStore().isBackendReachable = false;
  const unreachable = await store.applyDsoTargetEdit(edit(0), EDITED);
  assert.match(unreachable.error, /could not be saved/);
  assert.deepEqual(calls, []);
});

// Everything that can end an edit while the sequence is still being read
const ENDINGS = {
  'the connection is lost': () => apiStore().clearAllStates(),
  'the connection is lost and back again': () => {
    apiStore().clearAllStates();
    apiStore().isBackendReachable = true;
    apiStore().showSkyAtlas = true;
  },
  'another instance is selected in place': () => apiStore().connectionEpoch++,
  // After the setup an instance switch reloads the page; the address changes first.
  'another instance is selected': () => (useSettingsStore().connection.ip = '10.0.0.99'),
  'the atlas is closed': () => (apiStore().showSkyAtlas = false),
  'another target is opened': () =>
    (apiStore().skyAtlasPlan = { edit: { ...apiStore().skyAtlasPlan.edit } }),
};
for (const [event, end] of Object.entries(ENDINGS)) {
  test(`writes nothing when ${event} before the sequence has been read`, async (t) => {
    const current = tree(dso('id_3', 'M31', M31));
    const { store, calls, edit } = setup(t, current);
    let answer;
    t.mock.method(apiService, 'fetchSequenceCurrent', () => new Promise((r) => (answer = r)));

    const applied = store.applyDsoTargetEdit(edit(0), EDITED);
    end();
    answer(current);

    assert.equal((await applied).ok, false);
    assert.deepEqual(calls, []);
  });
}

test('the late answer of the instance before a switch does not replace the sequence', async (t) => {
  const { store } = setup(t, []);
  let answer;
  t.mock.method(apiService, 'fetchSequenceCurrent', () => new Promise((r) => (answer = r)));

  const held = store.data;
  const loading = store.loadCurrent();
  apiStore().connectionEpoch++;
  answer(tree(dso('id_9', 'M42', M31)));
  assert.equal(await loading, false);
  assert.equal(store.data, held);
});

// What the plugin sends for NINA's InputTarget: exact seconds, and a name apart from the container's
const exactDso = (id, name, { targetName = name, raSeconds = 44.1, decSeconds = 9 } = {}) =>
  dso(id, name, {
    TargetName: targetName,
    PositionAngle: 35,
    InputCoordinates: {
      RAHours: 0,
      RAMinutes: 42,
      RASeconds: raSeconds,
      NegativeDec: false,
      DecDegrees: 41,
      DecMinutes: 16,
      DecSeconds: decSeconds,
    },
  });

test('the fingerprint tells targets apart that look the same when rounded', () => {
  const base = dsoTargetFingerprint(exactDso('a', 'M31'));
  assert.equal(dsoTargetFingerprint(exactDso('b', 'M31')), base);
  assert.notEqual(dsoTargetFingerprint(exactDso('a', 'M31', { raSeconds: 44.4 })), base);
  assert.notEqual(dsoTargetFingerprint(exactDso('a', 'M31', { decSeconds: 9.3 })), base);
  assert.notEqual(dsoTargetFingerprint(exactDso('a', 'M31', { targetName: 'M32' })), base);
  assert.notEqual(dsoTargetFingerprint(exactDso('a', 'Panel 1', { targetName: 'M31' })), base);
});

test('writes nothing over a target that was moved by a fraction of a second', async (t) => {
  const { store, calls, edit } = setup(t, tree(exactDso('id_3', 'M31', { raSeconds: 44.4 })));
  const opened = edit(0);
  opened.fingerprint = dsoTargetFingerprint(exactDso('id_3', 'M31', { raSeconds: 44.1 }));

  // Even when the new framing is only a few arcseconds away from where it was moved to
  const near = { raDeg: (42 / 60 + 44.2 / 3600) * 15, decDeg: 41.269167, rotation: 35 };
  const result = await store.applyDsoTargetEdit(opened, near);
  assert.match(result.error, /changed in the meantime/);
  assert.deepEqual(calls, []);
});

test('keeps the name of the target, or the one of its container when it has none', async (t) => {
  for (const [targetName, written] of [
    ['M31', 'M31'],
    ['', 'Panel 1'],
  ]) {
    const container = exactDso('id_3', 'Panel 1', { targetName });
    const { store, calls, edit } = setup(t, tree(container));
    const opened = edit(0);
    opened.fingerprint = dsoTargetFingerprint(container);
    await store.applyDsoTargetEdit(opened, EDITED);
    assert.equal(calls[0][0], written);
    t.mock.restoreAll();
  }
});

test('reports what NINA answers to a refused change', async (t) => {
  const { store, edit } = setup(t, tree(dso('id_3', 'M31', M31)), {
    answer: apiFailure(409, { Error: 'Sequence is not editable' }),
  });

  assert.deepEqual(await store.applyDsoTargetEdit(edit(0), EDITED), {
    ok: false,
    error: 'Sequence is not editable',
  });
});

test('the fingerprint covers name, position and angle, not the exposures', () => {
  const base = dsoTargetFingerprint(dso('a', 'M31', M31));
  assert.equal(dsoTargetFingerprint({ ...dso('b', 'M31', M31, 'FINISHED'), Items: [] }), base);
  assert.notEqual(dsoTargetFingerprint(dso('a', 'M32', M31)), base);
  assert.notEqual(dsoTargetFingerprint(dso('a', 'M31', LMC)), base);
  assert.notEqual(dsoTargetFingerprint(dso('a', 'M31', M31.replace('35', '36'))), base);
  assert.equal(dsoContainerPositionAngle(dso('a', 'M31', M31)), 35);
  assert.equal(dsoContainerPositionAngle({}), 0);
});

test('a lost connection ends the edit and leaves the normal atlas open', () => {
  freshPinia();
  const store = apiStore();
  const framingStore = useFramingStore();
  const mosaic = framingStore.isMosaicMode;

  store.showSkyAtlas = true;
  store.skyAtlasPlan = { name: 'M31', edit: { id: 'id_3' } };
  store.clearAllStates();
  assert.equal(store.showSkyAtlas, false);
  assert.equal(store.skyAtlasPlan, null);

  store.showSkyAtlas = true;
  store.skyAtlasPlan = { name: 'M31' };
  store.clearAllStates();
  assert.equal(store.showSkyAtlas, true);
  assert.equal(store.skyAtlasPlan, null);
  assert.equal(framingStore.isMosaicMode, mosaic);
});
