// The status lines the TPPA plugin sends are English and fixed (read from
// NINA.Plugins.PolarAlignment.dll). The common ones get a translation key.
// Compared by their start: lines carry a number, a name or, while the plugin waits, "1 s / 5 s".
const STARTS = [
  ['Capturing new image to solve', 'capturing'],
  ['Solving image', 'solving'],
  ['Plate Solving', 'solving'],
  ['Solve...', 'solving'],
  ['Plate solve attempt', 'solveAttempt'],
  ['Image capture failed', 'captureRetry'],
  ['Plate solve failed', 'solveRetry'],
  ['Moving to next point', 'nextPoint'],
  ['Moving axis by', 'movingAxis'],
  ['Move mount along RA axis', 'turnAxis'],
  ['Moved far enough', 'turnedEnough'],
  ['Slewing to initial position', 'slewInitial'],
  ['Waiting for mount to stop slewing', 'waitMount'],
  ['Waiting for dome to synchronize', 'waitDome'],
  ['Waiting for things to settle', 'settling'],
  ['Settling', 'settling'],
  ['Calculating Error', 'calculating'],
];

/** Translation key (under components.tppa.status) for a TPPA status line, or null. */
export function tppaStatusKey(status) {
  const text = String(status ?? '').trim();
  if (!text) return null;
  return STARTS.find(([start]) => text.startsWith(start))?.[1] ?? null;
}
