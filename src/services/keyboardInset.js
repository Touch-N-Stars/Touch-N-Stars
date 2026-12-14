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
 */

const CSS_VAR = '--keyboard-inset';

let installed = false;
let current = -1;
let keyboardHeight = 0;
// Page height while no keyboard is open: the reference for how much the page shrank.
let baselineHeight = 0;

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

// Once the dialog has moved, bring the focused field back into view. A search field goes to
// the top so its results below it get the room.
export function revealFocusedField(doc = document) {
  const el = doc.activeElement;
  if (!isEditable(el)) return;
  el.scrollIntoView({ block: el.type === 'search' ? 'start' : 'nearest' });
}

function afterLayout(fn) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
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
    afterLayout(() => revealFocusedField());
  };
  const onHide = () => {
    keyboardHeight = 0;
    setInset(0);
  };

  Keyboard.addListener('keyboardWillShow', onShow);
  Keyboard.addListener('keyboardDidShow', onShow);
  Keyboard.addListener('keyboardWillHide', onHide);
}

function installBrowser() {
  const vv = window.visualViewport;
  if (!vv) return;
  let wasOpen = false;
  const update = () => {
    const overlap = browserOverlap();
    setInset(overlap);
    const open = overlap > 0;
    if (open && !wasOpen) afterLayout(() => revealFocusedField());
    wasOpen = open;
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
    if (platform === 'ios' || platform === 'android') installNative();
    else if (platform === 'web') installBrowser();
  } catch (error) {
    console.warn('[keyboardInset] setup failed:', error);
  }
}
