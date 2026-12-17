/** A one-finger drag stops tracking; an entire two-finger gesture keeps pinch zoom active. */
export function createSkyPanDetector(onPan, setReducedDetail) {
  const pointers = new Map();
  let pinch = false;
  let panning = false;
  let frame = null;
  let previousTime = null;
  let slowFrames = 0;
  let reduced = false;
  let moved = false;
  function sampleFrame(time) {
    frame = null;
    if (!moved) {
      previousTime = null;
      slowFrames = 0;
      return;
    }
    moved = false;
    // Drop the lines only after sustained missed frames, never on a single
    // hiccup. Keep the decision until release to avoid toggling mid-drag.
    slowFrames = previousTime !== null && time - previousTime > 25 ? slowFrames + 1 : 0;
    previousTime = time;
    if (slowFrames >= 3) {
      reduced = true;
      setReducedDetail(true);
    } else {
      frame = requestAnimationFrame(sampleFrame);
    }
  }
  function finishPan() {
    if (!panning) return;
    panning = false;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    previousTime = null;
    slowFrames = 0;
    moved = false;
    if (reduced) setReducedDetail(false);
    reduced = false;
  }
  return {
    down(event) {
      if (event.button !== undefined && event.button !== 0) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size > 1) {
        pinch = true;
        finishPan();
      }
    },
    move(event) {
      const start = pointers.get(event.pointerId);
      if (!start || pinch || pointers.size !== 1) return;
      if (!panning) {
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8) return;
        panning = true;
        onPan();
      }
      if (!reduced && event.pointerType === 'touch' && setReducedDetail) {
        moved = true;
        if (frame === null) frame = requestAnimationFrame(sampleFrame);
      }
    },
    end(event) {
      if (pointers.delete(event.pointerId)) finishPan();
      if (!pointers.size) pinch = false;
    },
    reset() {
      pointers.clear();
      pinch = false;
      finishPan();
    },
  };
}
