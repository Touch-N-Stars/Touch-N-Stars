import { alignViewToHorizon, unprojectEquatorial } from '@acocalypso/celestia-atlas';

export function pointOnSky({ view, observer, utcMs, coordinateMode }, rect, x, y) {
  if (!rect.width || !rect.height) return null;
  const projection =
    coordinateMode === 'horizontal' ? alignViewToHorizon(view, observer, utcMs) : view;
  return unprojectEquatorial(x - rect.left, y - rect.top, projection, rect.width, rect.height);
}

export function createFramingGesture(progress, activate) {
  const pointers = new Set();
  let start = null;
  let timer;
  let held = null;
  function cancel() {
    clearTimeout(timer);
    start = null;
    progress(null);
  }
  return {
    down(e) {
      if (e.button !== 0) return;
      pointers.add(e.pointerId);
      if (pointers.size > 1 || e.isPrimary === false) {
        held = null;
        cancel();
        return;
      }
      start = { x: e.clientX, y: e.clientY };
      progress(start);
      timer = setTimeout(() => {
        const point = start;
        held = e.pointerId;
        cancel();
        activate(point);
      }, 600);
    },
    move(e) {
      // The viewer still owns pointerup, but dragging from the old origin would
      // undo the new centre as the finger lifts.
      if (held === e.pointerId) e.stopPropagation();
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 8) cancel();
    },
    end(e) {
      if (!pointers.delete(e.pointerId)) return;
      held = null;
      cancel();
    },
    reset() {
      pointers.clear();
      held = null;
      cancel();
    },
  };
}
