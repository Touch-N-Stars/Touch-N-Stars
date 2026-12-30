// Keep the last exact angle until the displayed tenth changes. This also
// avoids a small corrective animation on the first clock tick after a pan.
export function clockCompassBearing(previous, next) {
  return previous.toFixed(1) === next.toFixed(1) ? previous : next;
}
