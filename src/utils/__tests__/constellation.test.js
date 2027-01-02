import test from 'node:test';
import assert from 'node:assert/strict';
import { getConstellation, getConstellationFull } from '../constellation.js';

test('well-known objects are in their constellation', () => {
  const objects = {
    M42: [83.8, -5.4, 'Ori'],
    M33: [23.46, 30.66, 'Tri'],
    M45: [56.75, 24.12, 'Tau'],
    M13: [250.42, 36.46, 'Her'],
    M27: [299.9, 22.72, 'Vul'],
    M57: [283.4, 33.03, 'Lyr'],
    M16: [274.7, -13.8, 'Ser'],
    M44: [130.1, 19.67, 'Cnc'],
    M83: [204.25, -29.87, 'Hya'],
    'NGC 253': [11.89, -25.29, 'Scl'],
    'NGC 2244': [97.98, 4.94, 'Mon'],
    'NGC 6960': [312.2, 30.7, 'Cyg'],
    'NGC 1499': [60.8, 36.4, 'Per'],
    'IC 1396': [324.8, 57.5, 'Cep'],
    Polaris: [37.95, 89.26, 'UMi'],
    'Large Magellanic Cloud': [80.9, -69.8, 'Dor'],
  };
  for (const [name, [ra, dec, expected]] of Object.entries(objects)) {
    assert.equal(getConstellation(ra, dec), expected, name);
  }
  assert.equal(getConstellationFull(83.8, -5.4), 'Orion');
});

test('every place in the sky has a constellation', () => {
  for (let ra = 0; ra < 360; ra += 5) {
    for (let dec = -90; dec <= 90; dec += 5) {
      assert.notEqual(getConstellation(ra, dec), '?', `${ra} ${dec}`);
    }
  }
});
