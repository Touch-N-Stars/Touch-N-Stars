import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasTarget, completeMosaics } from '../atlasTargets.js';
import { parseTelescopiusCsv } from '../csvImport.js';
import {
  panelOverview,
  projectPanels,
} from '../../../../integrations/celestiaAtlas/panelOverview.js';

const { targets } =
  parseTelescopiusCsv(`Catalogue Entry,Right Ascension (j2000),Declination (j2000),Label
,"5h 28' 38""","-6º 29' 09""",Orion Nebula - pane 4 of 4
,"5h 28' 40""","-4º 17' 23""",Orion Nebula - pane 2 of 4
M 42,"5h 41' 54""","-4º 17' 23""",Orion Nebula - pane 1 of 4
,"5h 41' 56""","-6º 29' 09""",Orion Nebula - pane 3 of 4`);

test('single targets use J2000 degrees and preserve a supplied angle including zero', () => {
  const target = { name: 'M 42', coordinates: { ra: 5.5, dec: -90 } };
  assert.deepEqual(atlasTarget(target).coordinates, { raDeg: 82.5, decDeg: -90, frame: 'J2000' });
  for (const angle of [0, 75.5])
    assert.equal(atlasTarget({ ...target, positionAngle: angle }).positionAngle, angle);
  assert.equal(atlasTarget(target).positionAngle, null);
  for (const coordinates of [
    { ra: 24, dec: 0 },
    { ra: 0, dec: 91 },
    { ra: null, dec: 0 },
  ])
    assert.equal(atlasTarget({ ...target, coordinates }), null);
});

test('Orion labels retain their numbering and field centres even with a catalogue name', () => {
  const [group] = completeMosaics([...targets, { name: 'M 31' }]);
  assert.equal(group.name, 'Orion Nebula');
  assert.deepEqual(
    group.panels.map((p) => p.number),
    [1, 2, 3, 4]
  );
  assert.deepEqual(
    group.panels.map((p) => p.coordinates),
    [2, 1, 3, 0].map((i) => atlasTarget(targets[i]).coordinates)
  );
  for (const [width, height] of [
    [390, 700],
    [748, 358],
    [320, 464],
    [1024, 640],
  ]) {
    const view = panelOverview(group.panels, width, height);
    const markers = projectPanels(
      group.panels,
      {
        view,
        coordinateMode: 'horizontal',
        observer: { latitudeDeg: 50, longitudeDeg: 10, elevationM: 0 },
      },
      Date.UTC(2026, 11, 20),
      width,
      height
    );
    assert.equal(markers.length, 4);
    const toolbarTop = height - (height === 358 ? 92 : 132);
    for (const { x, y } of markers)
      assert.ok(x > 24 && x < width - 24 && y > 24 && y + 24 < toolbarTop);
  }
});

test('incomplete, duplicate, inconsistent and invalid groups are omitted', () => {
  const rest = targets.slice(1);
  for (const replacement of [
    targets[1],
    { ...targets[0], name: 'Orion Nebula - pane 4 of 5' },
    { ...targets[0], coordinates: null },
  ]) {
    assert.deepEqual(completeMosaics([...rest, replacement]), []);
  }
  assert.deepEqual(completeMosaics(rest), []);
});

test('an overview spanning midnight centres on 0h', () => {
  const panels = [359, 1].map((raDeg) => ({ coordinates: { raDeg, decDeg: 0 } }));
  const view = panelOverview(panels, 700, 700);
  assert.ok(Math.min(view.center.raDeg, 360 - view.center.raDeg) < 1e-8);
  assert.ok(view.fovDeg > 2 && view.fovDeg < 4);
});

test('a temporarily hidden atlas still gets a finite zoom when reopened', () => {
  const [{ panels }] = completeMosaics(targets);
  const { fovDeg } = panelOverview(panels, 0, 0);
  assert.ok(Number.isFinite(fovDeg) && fovDeg > 0);
});
