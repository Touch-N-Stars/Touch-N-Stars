import test from 'node:test';
import assert from 'node:assert/strict';

const { suggestedMeridianLimit, meridianLimitTooSmall, meridianLimitMinutes, pierSideBlocksFlip } =
  await import('@/utils/meridianLimits');

const few = { PauseTimeBeforeMeridian: 0, MinutesAfterMeridian: 5, MaxMinutesAfterMeridian: 15 };

test('the suggested limit is the latest flip time plus the margin, in 0.25° steps', () => {
  assert.equal(suggestedMeridianLimit(few), 5);
  assert.equal(suggestedMeridianLimit({ MaxMinutesAfterMeridian: 10 }), 3.75);
  assert.equal(suggestedMeridianLimit({ MaxMinutesAfterMeridian: 11 }), 4);
  assert.equal(suggestedMeridianLimit(undefined), 1.25);
});

test('a limit at the meridian blocks the flip, the suggested one does not', () => {
  assert.equal(meridianLimitTooSmall(0, 0, few), true);
  assert.equal(meridianLimitTooSmall(3.75, 15, few), true);
  assert.equal(meridianLimitTooSmall(5, 5, few), false);
  assert.equal(meridianLimitTooSmall(15, 15, few), false);
});

test('with a pause before the meridian the limit is not judged', () => {
  const barely = {
    PauseTimeBeforeMeridian: 2,
    MinutesAfterMeridian: 0,
    MaxMinutesAfterMeridian: 2,
  };
  assert.equal(meridianLimitTooSmall(0, 0, barely), false);
});

test('missing limits are not judged', () => {
  assert.equal(meridianLimitTooSmall(null, 5, few), false);
  assert.equal(meridianLimitTooSmall(undefined, undefined, few), false);
});

test('minutes come from the smaller limit', () => {
  assert.equal(meridianLimitMinutes(5, 2.5), 10);
});

test('"Best" blocks the flip while the target is still inside the limit', () => {
  assert.equal(pierSideBlocksFlip('Best', 5, 5, few), true);
  assert.equal(pierSideBlocksFlip('Best', undefined, undefined, few), true);
});

test('"Best" flips when the flip starts past the limit, as with a pause and 0°', () => {
  const asiairLike = { PauseTimeBeforeMeridian: 2, MinutesAfterMeridian: 2 };
  assert.equal(pierSideBlocksFlip('Best', 0, 0, asiairLike), false);
  assert.equal(pierSideBlocksFlip('Best', 0, 0, { MinutesAfterMeridian: 0 }), false);
});

test('a fixed pier side never blocks the flip', () => {
  assert.equal(pierSideBlocksFlip('East', 5, 5, few), false);
  assert.equal(pierSideBlocksFlip('West', 5, 5, few), false);
  assert.equal(pierSideBlocksFlip(undefined, 5, 5, few), false);
});
