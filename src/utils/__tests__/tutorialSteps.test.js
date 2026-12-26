import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tutorialSteps } from '../tutorialSteps.js';

const en = JSON.parse(fs.readFileSync(new URL('../../locales/en.json', import.meta.url), 'utf8'));
const lookup = (key) => key.split('.').reduce((node, part) => node?.[part], en);
const VARIANTS = [{}, { areaNavigation: true }, { simpleMode: true }];

test('every step has a title and a text, and every text is used', () => {
  const steps = VARIANTS.flatMap(tutorialSteps);
  for (const { titleKey, textKey } of steps) {
    assert.equal(typeof lookup(titleKey), 'string', titleKey);
    assert.equal(typeof lookup(textKey), 'string', textKey);
  }
  const used = new Set(steps.flatMap(({ titleKey, textKey }) => [titleKey, textKey]));
  for (const [id, texts] of Object.entries(lookup('components.tutorial.steps'))) {
    for (const name of Object.keys(texts)) {
      assert.ok(used.has(`components.tutorial.steps.${id}.${name}`), `${id}.${name} is unused`);
    }
  }
});

test('the tour only names what the navigation shows', () => {
  const ids = (options) => tutorialSteps(options).map(({ id }) => id);
  assert.ok(ids({}).includes('navigation'));
  assert.ok(!ids({}).includes('rig'));
  assert.ok(ids({ areaNavigation: true }).includes('rig'));
  assert.ok(!ids({ areaNavigation: true }).includes('navigation'));
  // The simple mode has neither a "More" menu nor an equipment page, also with four areas chosen
  assert.deepEqual(ids({ simpleMode: true, areaNavigation: true }), [
    'home',
    'atlas',
    'plan',
    'statusBar',
    'settings',
  ]);
});
