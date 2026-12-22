import { onBeforeUnmount, watch } from 'vue';

const SCROLLABLE = /^(auto|scroll|overlay)$/;

// Whether something between target and overlay (inclusive) can still scroll vertically in the
// direction of delta: positive towards the end of the content, negative towards its start.
export function canScrollInside(target, overlay, delta) {
  for (let el = target; el; el = el.parentElement) {
    const room = el.scrollHeight - el.clientHeight;
    if (room > 0 && SCROLLABLE.test(getComputedStyle(el).overflowY)) {
      // Fractional scroll positions never quite reach the end.
      if (delta > 0 ? el.scrollTop < room - 1 : el.scrollTop > 0) return true;
    }
    if (el === overlay) return false;
  }
  return false;
}

/**
 * Keeps the page still while the user scrolls in an overlay above it: a swipe or wheel turn that
 * nothing inside the overlay can follow is dropped instead of being handed to the page. Locking
 * the page with overflow: hidden would shift its layout and would have to be counted across
 * nested dialogs; overscroll-behavior alone does nothing for a list that fits, for the header,
 * or before iOS 16.
 *
 * @param {import('vue').Ref<HTMLElement|null>} overlay the overlay's root element
 */
export function useScrollGuard(overlay) {
  let start = null;

  function onTouchStart(event) {
    const [touch] = event.touches;
    start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
  }

  function onTouchMove(event) {
    // No start: a pinch, or a swipe already left to the content.
    if (!start || event.touches.length !== 1) return;
    const [touch] = event.touches;
    const deltaX = start.x - touch.clientX;
    const deltaY = start.y - touch.clientY;
    if (!deltaX && !deltaY) return;
    // Sideways swipes and sliders do not move the page.
    if (Math.abs(deltaX) > Math.abs(deltaY) || event.target.type === 'range') {
      start = null;
      return;
    }
    if (canScrollInside(event.target, overlay.value, deltaY)) {
      // The browser keeps the whole gesture on the element it started to scroll.
      start = null;
      return;
    }
    if (event.cancelable) event.preventDefault();
  }

  function onWheel(event) {
    // ctrl + wheel is the browser zoom
    if (event.ctrlKey || !event.deltaY || !event.cancelable) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (!canScrollInside(event.target, overlay.value, event.deltaY)) event.preventDefault();
  }

  function release(element) {
    element.removeEventListener('touchstart', onTouchStart);
    element.removeEventListener('touchmove', onTouchMove);
    element.removeEventListener('wheel', onWheel);
  }

  watch(overlay, (element, previous) => {
    if (previous) release(previous);
    if (!element) return;
    element.addEventListener('touchstart', onTouchStart, { passive: true });
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('wheel', onWheel, { passive: false });
  });

  onBeforeUnmount(() => {
    if (overlay.value) release(overlay.value);
  });
}
