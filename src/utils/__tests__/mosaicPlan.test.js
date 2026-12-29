import test from 'node:test';
import assert from 'node:assert/strict';

const { addMosaicToSequence, mosaicTargets } = await import('@/utils/mosaicPlan');

const PANELS = [1, 2, 3, 4].map((n) => ({ label: `${n}`, ra: n, dec: -n, rotation: 30 }));
const TARGETS = mosaicTargets('M45', PANELS);

// A sequence that behaves like sequenceV2Store: a copy stands right behind its source.
function fakeSequence(names = [], { failSetAt = 0, failCopyAt = 0 } = {}) {
  let nextId = 0;
  let sets = 0;
  let copies = 0;
  const list = names.map((name) => ({ id: `old${nextId++}`, name, exposures: name }));
  const at = (id) => list.findIndex((target) => target.id === id);
  const insert = (index, target) => {
    list.splice(index, 0, { ...target, id: `new${nextId++}` });
    return { ok: true, id: list[index].id };
  };
  return {
    list,
    names: () => list.map((target) => target.name),
    async copyDsoTarget(id) {
      if (++copies === failCopyAt) return { ok: false, error: 'no copy' };
      return insert(at(id) + 1, list[at(id)]);
    },
    async addDsoTarget(afterId) {
      return insert(afterId ? at(afterId) + 1 : list.length, { name: '', exposures: null });
    },
    async setDsoTarget(id, name, ra, dec, rotation) {
      if (++sets === failSetAt) return { ok: false, error: 'refused' };
      Object.assign(list[at(id)], { name, ra, dec, rotation });
      return { ok: true };
    },
    async remove(id) {
      list.splice(at(id), 1);
      return true;
    },
  };
}

test('every panel becomes a target of its own with number, position and angle', () => {
  assert.deepEqual(TARGETS[1], { name: 'M45 Panel 2', ra: 2, dec: -2, rotation: 30 });
});

test('the panels stand in order behind the copied target, which stays', async () => {
  const sequence = fakeSequence(['M31', 'M42']);
  const progress = [];
  const result = await addMosaicToSequence(
    TARGETS,
    { mode: 'copy', sourceId: 'old0' },
    { sequence, onProgress: (added) => progress.push(added) }
  );
  assert.deepEqual(result, { ok: true, added: 4 });
  assert.deepEqual(sequence.names(), [
    'M31',
    'M45 Panel 1',
    'M45 Panel 2',
    'M45 Panel 3',
    'M45 Panel 4',
    'M42',
  ]);
  assert.ok(sequence.list.slice(1, 5).every((target) => target.exposures === 'M31'));
  assert.deepEqual(progress, [1, 2, 3, 4]);
});

test('without a template all panels get what the first one was prepared with', async () => {
  const sequence = fakeSequence();
  let prepared = 0;
  const prepareFirst = async (id) => {
    prepared += 1;
    sequence.list.find((target) => target.id === id).exposures = '28 x 120 s';
    return { ok: true };
  };
  await addMosaicToSequence(TARGETS, { mode: 'new', afterId: null }, { sequence, prepareFirst });
  assert.equal(prepared, 1);
  assert.deepEqual(
    sequence.list.map((target) => target.exposures),
    Array(4).fill('28 x 120 s')
  );
});

test('a target without a position takes the first panel', async () => {
  const sequence = fakeSequence(['Target']);
  await addMosaicToSequence(TARGETS, { mode: 'replace', id: 'old0' }, { sequence });
  assert.equal(sequence.list.length, 4);
  assert.equal(sequence.list[0].name, 'M45 Panel 1');
});

test('a panel that cannot get its position is taken out, the complete ones are counted', async () => {
  const sequence = fakeSequence(['M31'], { failSetAt: 3 });
  const result = await addMosaicToSequence(
    TARGETS,
    { mode: 'copy', sourceId: 'old0' },
    { sequence }
  );
  assert.deepEqual(result, { ok: false, error: 'refused', added: 2 });
  assert.deepEqual(sequence.names(), ['M31', 'M45 Panel 1', 'M45 Panel 2']);
});

test('a target that was there before is never removed', async () => {
  const sequence = fakeSequence(['Target'], { failSetAt: 1 });
  await addMosaicToSequence(TARGETS, { mode: 'replace', id: 'old0' }, { sequence });
  assert.deepEqual(sequence.names(), ['Target']);
});

test('a failed copy and a lost rig end it', async () => {
  const failing = fakeSequence(['M31'], { failCopyAt: 2 });
  const choice = { mode: 'copy', sourceId: 'old0' };
  const failed = await addMosaicToSequence(TARGETS, choice, { sequence: failing });
  assert.equal(failed.ok, false);
  assert.equal(failed.added, 1);

  const sequence = fakeSequence(['M31']);
  let current = true;
  const lost = await addMosaicToSequence(TARGETS, choice, {
    sequence,
    isCurrent: () => current,
    onProgress: () => (current = false),
  });
  assert.deepEqual(lost, { ok: false, added: 1 });
  assert.deepEqual(sequence.names(), ['M31', 'M45 Panel 1']);
});
