import test from 'node:test';
import assert from 'node:assert/strict';
import { guideRms } from '../guideRms.js';

const guiderInfo = { RMSError: { Total: { Pixel: 0.421, Arcseconds: 0.842 } } };
const scaled = (PHD2GuiderScale) => ({
  guiderInfo,
  profileInfo: { GuiderSettings: { PHD2GuiderScale } },
});

test('the RMS comes in the unit of the profile', () => {
  assert.deepEqual(guideRms(scaled('ARCSECONDS'), 'Total'), { text: '0.84', inArcseconds: true });
  assert.deepEqual(guideRms(scaled('PIXELS'), 'Total'), { text: '0.42', inArcseconds: false });
});

test('there is no RMS before the guider reports one', () => {
  assert.equal(guideRms(scaled('ARCSECONDS'), 'RA'), null);
  assert.equal(guideRms({ guiderInfo: undefined, profileInfo: undefined }, 'Total'), null);
});
