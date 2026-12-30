import test from 'node:test';
import assert from 'node:assert/strict';
import {
  barsMakeRoom,
  keyboardOverlap,
  keyboardTookHeight,
  revealFocusedField,
} from '../keyboardInset.js';

test('no keyboard covers nothing', () => {
  assert.equal(keyboardOverlap(0, 800, 800), 0);
});

test('WebView not resized: the whole keyboard covers the page', () => {
  assert.equal(keyboardOverlap(300, 800, 800), 300);
});

test('Android 15+ without the native fix: the WebView grows by the navigation bar', () => {
  assert.equal(keyboardOverlap(330, 760, 808), 330);
});

test('WebView resized by the keyboard height (iOS native resize): nothing left', () => {
  assert.equal(keyboardOverlap(300, 800, 500), 0);
});

test('WebView resized above the keyboard but not the navigation bar: not counted twice', () => {
  // Android 15+ with the MainActivity fix: shrank by keyboard minus the 48px nav bar margin.
  assert.equal(keyboardOverlap(330, 760, 478), 0);
});

test('a small shrink is subtracted from the keyboard height', () => {
  assert.equal(keyboardOverlap(300, 800, 760), 260);
});

function fakeDoc(el) {
  return { activeElement: el };
}

function fakeField(type) {
  const calls = [];
  return {
    type,
    calls,
    matches: (selector) => selector.includes('input'),
    scrollIntoView: (options) => calls.push(options),
  };
}

test('a focused search field goes to the top so its results stay visible', () => {
  const field = fakeField('search');
  revealFocusedField(fakeDoc(field));
  assert.deepEqual(field.calls, [{ block: 'start' }]);
});

test('other fields go to the middle, clear of the bars', () => {
  const field = fakeField('text');
  revealFocusedField(fakeDoc(field));
  assert.deepEqual(field.calls, [{ block: 'center' }]);
});

function fieldInside(container) {
  return {
    matches: (selector) => selector.includes('input'),
    closest: (selector) => (container && selector.includes(container) ? {} : null),
  };
}

test('the bars make room for a field on a page only', () => {
  assert.equal(barsMakeRoom(true, fieldInside(null)), true);
  assert.equal(barsMakeRoom(false, fieldInside(null)), false);
  assert.equal(barsMakeRoom(true, fieldInside('aria-modal')), false);
  assert.equal(barsMakeRoom(true, fieldInside('data-status-bar')), false);
  assert.equal(barsMakeRoom(true, null), false);
});

test('a browser page that loses height counts as keyboard only with a focused field', () => {
  const field = fieldInside(null);
  assert.equal(keyboardTookHeight(300, false, field), true);
  assert.equal(keyboardTookHeight(300, false, null), false);
  assert.equal(keyboardTookHeight(56, false, field), false); // address bar
  // The focus may leave before the keyboard does
  assert.equal(keyboardTookHeight(300, true, null), true);
  assert.equal(keyboardTookHeight(0, true, field), false);
});

test('nothing happens without a focused field', () => {
  assert.doesNotThrow(() => revealFocusedField(fakeDoc(null)));
  const button = { matches: () => false, scrollIntoView: () => assert.fail('scrolled') };
  revealFocusedField(fakeDoc(button));
});
