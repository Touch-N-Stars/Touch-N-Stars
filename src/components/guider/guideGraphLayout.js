// How the PHD2 page and the guide graph share the screen. Kept apart from the components so the
// numbers can be tested without a browser.

const NAVIGATION_HEIGHT = 82; // upright only, sideways the navigation stands at the left
const STATUS_BAR_HEIGHT = 56;
/** Header, legend and the lowest chart that still tells something */
const LOWEST_OPEN_GRAPH = 160;

/** Whether the graph has to shrink to its header, because the page asks for `pageRoom` px. */
export function graphBecomesStrip({ viewportHeight, isLandscape, pageRoom }) {
  if (!pageRoom) return false;
  const bars = STATUS_BAR_HEIGHT + (isLandscape ? 0 : NAVIGATION_HEIGHT);
  return viewportHeight - bars - pageRoom < LOWEST_OPEN_GRAPH;
}

export function needsInlineSettings({ width, height }) {
  return width > height && height <= 360;
}

/**
 * CSS max-height of the graph above the status bar: a share of the screen, but never so much that
 * the page keeps less than it needs.
 */
export function graphMaxHeight({ inPage, isLandscape, pageRoom, fullScreen, inlineSettings }) {
  const top = `${isLandscape ? 0 : NAVIGATION_HEIGHT}px${fullScreen ? '' : ' - var(--subnav-offset)'}`;
  // The atlas needs three rows for search, tonight and the toolbar.
  let needed = inPage ? '10.5rem' : '12rem';
  if (isLandscape && !fullScreen) needed = inPage && inlineSettings ? '11rem' : '8.5rem';
  const room = pageRoom ? `${pageRoom}px` : needed;
  const left = `100dvh - ${top} - var(--statusbar-height) - env(safe-area-inset-bottom, 0px) - ${room}`;
  const minimum =
    isLandscape && fullScreen ? '4.375rem' : isLandscape && inPage ? '5rem' : '9.5rem';
  return `min(${inPage ? 44 : 60}vh, max(${minimum}, ${left}))`;
}

const BUTTON = 48;
const NARROWEST_BUTTON = 38; // all seven in one row on a phone 320 px wide
const GAP = 4;
const EDGE = 4;

const strip = (count, size) => count * (size + GAP) - GAP + 2 * EDGE;

/**
 * Places the PHD2 buttons next to the camera picture instead of on it: in rows above it or in
 * columns at its right, whatever leaves the picture larger.
 *
 * @returns {{ side: 'top' | 'right', perLine: number, button: number, thickness: number }}
 *   perLine: buttons in a row or a column; button: width of one in px; thickness: what the
 *   buttons take from the area, in px
 */
export function arrangeControls({ width, height, buttons, aspect = 4 / 3 }) {
  const pictureWidth = (w, h) => Math.min(w, h * aspect);
  // Not measured yet, or no room for anything: one row, the picture gets what is left
  let best = {
    side: 'top',
    perLine: buttons,
    button: NARROWEST_BUTTON,
    thickness: strip(1, BUTTON),
  };
  let widest = 0;
  const consider = (option, picture) => {
    if (picture <= widest) return;
    widest = picture;
    best = option;
  };
  for (let lines = 1; lines <= buttons; lines++) {
    const perLine = Math.ceil(buttons / lines);
    const thickness = strip(lines, BUTTON);
    const button = Math.min(BUTTON, Math.floor((width - 2 * EDGE + GAP) / perLine - GAP));
    if (button >= NARROWEST_BUTTON) {
      const picture = pictureWidth(width, height - thickness);
      consider({ side: 'top', perLine, button, thickness }, picture);
    }
    if (strip(perLine, BUTTON) <= height) {
      const picture = pictureWidth(width - thickness, height);
      consider({ side: 'right', perLine, button: BUTTON, thickness }, picture);
    }
  }
  return best;
}
