import { ref, computed } from 'vue';

const readSize = () => ({ width: window.innerWidth, height: window.innerHeight });

const orientation = ref(readSize());
const isLandscape = ref(orientation.value.width > orientation.value.height);

/**
 * Whether the layout is landscape after a resize. The on-screen keyboard takes height only and
 * can leave a phone held upright wider than high, so while typing the width decides: unchanged it
 * is the keyboard, otherwise the device was turned.
 */
export function landscapeAfterResize(wasLandscape, from, to, typing) {
  if (!typing) return to.width > to.height;
  if (to.width === from.width) return wasLandscape;
  return to.width > from.width && to.width > to.height;
}

// The keyboard is open, opening or closing. A mouse-only computer has none.
function isTyping() {
  if (!window.matchMedia?.('(any-pointer: coarse)').matches) return false;
  return (
    document.documentElement.classList.contains('keyboard-open') ||
    Boolean(document.activeElement?.matches?.('input, textarea, [contenteditable="true"]'))
  );
}

// For the stylesheets: @media (orientation) would follow the keyboard (see tailwind.css).
function publish() {
  const root = document.documentElement;
  if (root?.dataset) root.dataset.orientation = isLandscape.value ? 'landscape' : 'portrait';
}

function updateOrientation() {
  const from = orientation.value;
  const to = readSize();
  if (to.width === from.width && to.height === from.height) return;
  isLandscape.value = landscapeAfterResize(isLandscape.value, from, to, isTyping());
  orientation.value = to;
  publish();
}

publish();
window.addEventListener('resize', updateOrientation);
window.addEventListener('orientationchange', updateOrientation);

export function useOrientation() {
  return {
    isLandscape: computed(() => isLandscape.value),
    orientation: computed(() => orientation.value),
  };
}
