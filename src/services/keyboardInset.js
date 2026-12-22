import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';

/**
 * Publishes how much of the page the on-screen keyboard really covers as the CSS variable
 * --keyboard-inset, so overlays can end above it (Modal, the setup wizard).
 *
 * "Really covers" matters: depending on platform and version the keyboard either shrinks the
 * page (Android 15+ through MainActivity, Chrome with interactive-widget=resizes-content, the
 * iOS Keyboard plugin's native resize) or lies on top of it. Only the part that is not already
 * taken off the page counts, so the two never add up.
 *
 * - Apps (iOS, Android): the Keyboard plugin reports the keyboard height, measured from the
 *   bottom of the screen. If the WebView did not shrink, it reaches down to there and the whole
 *   height is covered. iOS: the plugin is meant to resize the WebView ("native" mode), yet
 *   dialogs stayed covered there. Android 15+: nothing resizes it in builds without the
 *   MainActivity fix, and the edge-to-edge plugin even drops the navigation bar margin, so the
 *   WebView grows. If it shrank by most of the keyboard height, something native resized it
 *   already (MainActivity on Android 15+, adjustResize below, the iOS plugin) and nothing is
 *   left to cover - the remainder there is the navigation bar, not keyboard.
 * - Browser: the visual viewport tells what is still visible (iOS Safari keeps the layout
 *   viewport at full height).
 *
 * While the keyboard is open for a field on a page, the root element also carries the class
 * keyboard-open: tailwind.css then hides the bars that would take the little room left.
 */

const CSS_VAR = '--keyboard-inset';
const OPEN_CLASS = 'keyboard-open';
// Less than this is no keyboard: a hardware keyboard's suggestion bar, a browser's address bar.
const MIN_KEYBOARD_HEIGHT = 120;

let installed = false;
let current = -1;
let keyboardHeight = 0;
// Page height while no keyboard is open: the reference for how much the page shrank.
let baselineHeight = 0;
let baselineWidth = 0;
let keyboardOpen = false;

function setInset(px) {
  const value = Math.max(0, Math.round(px));
  if (value === current) return;
  current = value;
  document.documentElement.style.setProperty(CSS_VAR, `${value}px`);
}

export function keyboardOverlap(keyboard, baseline, height) {
  if (!keyboard) return 0;
  const shrunk = baseline - height;
  if (shrunk > keyboard / 2) return 0;
  return keyboard - Math.max(0, shrunk);
}

function nativeOverlap() {
  return keyboardOverlap(keyboardHeight, baselineHeight, window.innerHeight);
}

function isEditable(el) {
  return Boolean(el?.matches?.('input, textarea, [contenteditable="true"]'));
}

function browserOverlap() {
  const vv = window.visualViewport;
  // A pinch zoom also shrinks the visual viewport; that is no keyboard.
  if (!vv || Math.abs(vv.scale - 1) > 0.01) return 0;
  return window.innerHeight - vv.height - vv.offsetTop;
}

/**
 * Whether the bars make room for the focused field. Not for a field in a dialog, which lies above
 * the bars, nor for one in the status bar's own panels, which would vanish with the bar.
 */
export function barsMakeRoom(open, el) {
  return open && isEditable(el) && !el.closest('[aria-modal="true"], [data-status-bar]');
}

function applyOpenState(open) {
  keyboardOpen = open;
  const el = document.activeElement;
  // Between two fields nothing has focus for a moment: keep the bars as they are.
  if (open && !isEditable(el)) return;
  document.documentElement.classList.toggle(OPEN_CLASS, barsMakeRoom(open, el));
}

/** Browsers do not report the keyboard; a page that lost this much height to a field has one. */
export function keyboardTookHeight(lost, wasOpen, el) {
  return lost >= MIN_KEYBOARD_HEIGHT && (wasOpen || isEditable(el));
}

// Bring the focused field into the middle of the room that is left. A search field goes to the
// top so its results below it get the room.
export function revealFocusedField(doc = document) {
  const el = doc.activeElement;
  if (!isEditable(el)) return;
  el.scrollIntoView({ block: el.type === 'search' ? 'start' : 'center' });
}

function afterLayout(fn) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

// Moving on to the next field while the keyboard stays open
function followFocus() {
  document.addEventListener('focusin', ({ target }) => {
    if (!keyboardOpen || !isEditable(target)) return;
    applyOpenState(true);
    afterLayout(() => revealFocusedField());
  });
}

function installNative() {
  baselineHeight = window.innerHeight;
  const update = () => setInset(nativeOverlap());

  window.addEventListener('resize', () => {
    // Rotation and the like move the reference. Not while a field has focus: then the resize
    // may be the keyboard itself, arriving before the plugin's show event.
    if (!keyboardHeight && !isEditable(document.activeElement)) {
      baselineHeight = window.innerHeight;
    }
    update();
  });

  const onShow = ({ keyboardHeight: height }) => {
    keyboardHeight = Number(height) || 0;
    update();
    applyOpenState(keyboardHeight >= MIN_KEYBOARD_HEIGHT);
    afterLayout(() => revealFocusedField());
  };
  const onHide = () => {
    keyboardHeight = 0;
    setInset(0);
    applyOpenState(false);
  };

  Keyboard.addListener('keyboardWillShow', onShow);
  Keyboard.addListener('keyboardDidShow', onShow);
  Keyboard.addListener('keyboardWillHide', onHide);
}

function installBrowser() {
  const vv = window.visualViewport;
  if (!vv) return;
  baselineHeight = window.innerHeight;
  baselineWidth = window.innerWidth;
  // A desktop window made smaller while typing has no on-screen keyboard.
  const touch = window.matchMedia('(pointer: coarse)');
  let wasCovered = false;
  const update = () => {
    const overlap = browserOverlap();
    setInset(overlap);
    if (window.innerWidth !== baselineWidth) {
      baselineWidth = window.innerWidth;
      baselineHeight = window.innerHeight;
    } else if (!keyboardOpen && !isEditable(document.activeElement)) {
      baselineHeight = window.innerHeight;
    } else {
      baselineHeight = Math.max(baselineHeight, window.innerHeight);
    }
    const lost = baselineHeight - window.innerHeight + Math.max(0, overlap);
    const open = touch.matches && keyboardTookHeight(lost, keyboardOpen, document.activeElement);
    const covered = overlap > 0;
    const opened = (open && !keyboardOpen) || (covered && !wasCovered);
    if (open !== keyboardOpen) applyOpenState(open);
    if (opened) afterLayout(() => revealFocusedField());
    wasCovered = covered;
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
}

export function installKeyboardInset() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  setInset(0);

  try {
    const platform = Capacitor.getPlatform();
    followFocus();
    if (platform === 'ios' || platform === 'android') installNative();
    else if (platform === 'web') installBrowser();
  } catch (error) {
    console.warn('[keyboardInset] setup failed:', error);
  }
}
