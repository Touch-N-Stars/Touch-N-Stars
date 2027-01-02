// The decisions behind the flat panel page. No Vue, no stores.

const COVER_STATES = {
  Open: 'open',
  Closed: 'closed',
  NeitherOpenNorClosed: 'between',
  Error: 'error',
};

/** 'open', 'closed', 'between', 'error', 'unknown', or null for a panel without a cover. */
export function coverState(panel) {
  if (!panel?.SupportsOpenClose) return null;
  return COVER_STATES[panel.CoverState] ?? 'unknown';
}

/** What can be asked of the cover: both ways when it is not known where it stands. */
export function coverActions(panel) {
  const state = coverState(panel);
  if (state === null) return [];
  if (state === 'open') return ['close'];
  if (state === 'closed') return ['open'];
  return ['open', 'close'];
}

/** Whether the cover is where a command wanted it. */
export const coverReached = (action, panel) =>
  coverState(panel) === (action === 'open' ? 'open' : 'closed');

/**
 * The brightness can be set while the light is on. A panel without a light switch is switched by
 * its brightness, so it always can.
 */
export const canSetBrightness = (panel) =>
  panel?.MaxBrightness > 0 && Boolean(panel.LightOn || !panel.SupportsOnOff);
