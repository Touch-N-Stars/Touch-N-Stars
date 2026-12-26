// The core navigation entries and how they are spread over the bar and the "More" menu.
// Pure helpers (no Vue, no stores), so they can be unit tested with node --test.

// The course of a night, from setting up to the flats. Not by kind of device: a photographer looks
// for the next step.
export const NAV_GROUPS = ['prepare', 'plan', 'capture', 'after', 'system'];
const FALLBACK_GROUP = 'system';

/** The group a plugin asks for in its plugin.json (`navGroup`). */
export function pluginNavGroup(plugin) {
  return NAV_GROUPS.includes(plugin?.navGroup) ? plugin.navGroup : FALLBACK_GROUP;
}

export const CORE_NAV_ITEMS = [
  { id: 'overview', labelKey: 'nav.overview', to: '/overview', group: 'capture' },
  { id: 'equipment', labelKey: 'nav.equipment', to: '/equipment', group: 'prepare' },
  { id: 'camera', labelKey: 'nav.camera', to: '/camera', group: 'capture' },
  { id: 'autofocus', labelKey: 'nav.autofocus', to: '/autofocus', group: 'prepare' },
  { id: 'mount', labelKey: 'nav.mount', to: '/mount', group: 'prepare' },
  { id: 'polar', labelKey: 'nav.polar', to: '/polar-alignment', group: 'prepare' },
  { id: 'dome', labelKey: 'nav.dome', to: '/dome', group: 'prepare' },
  { id: 'flat', labelKey: 'nav.flatDevice', to: '/flat', group: 'after' },
  { id: 'switch', labelKey: 'nav.switch', to: '/switch', group: 'prepare' },
  { id: 'filter', labelKey: 'nav.filterWheel', to: '/filterwheel', group: 'capture' },
  { id: 'rotator', labelKey: 'nav.rotator', to: '/rotator', group: 'capture' },
  { id: 'guider', labelKey: 'nav.guider', to: '/guider', group: 'capture' },
  { id: 'sequence', labelKey: 'nav.sequence', to: '/sequence', group: 'capture' },
  { id: 'flats', labelKey: 'nav.flatWizard', to: '/flats', group: 'after' },
  { id: 'skyview', labelKey: 'nav.skyView', to: '/', group: 'plan' },
  { id: 'pins', labelKey: 'nav.pins', to: '/pins', group: 'system' },
  { id: 'settings', labelKey: 'nav.settings', to: '/settings', group: 'system' },
  { id: 'about', labelKey: 'nav.about', group: 'system' },
];

// The order the app shipped with until the "More" menu came. It was stored for every rig on the
// first start, so finding it means the user never sorted anything.
export const FORMER_DEFAULT_ORDER = [
  'equipment',
  'camera',
  'autofocus',
  'mount',
  'dome',
  'flat',
  'switch',
  'filter',
  'rotator',
  'guider',
  'sequence',
  'monitoring',
  'flats',
  'framing',
  'skyview',
  'settings',
  'about',
];

// The bar first, in the order of a night: where it stands, choose the target, check a picture, run
// the sequence. The rest by how often it is needed, which is also the order within the groups.
export const DEFAULT_ORDER = [
  'overview',
  'skyview',
  'camera',
  'sequence',
  'guider',
  'equipment',
  'polar',
  'mount',
  'autofocus',
  'filter',
  'rotator',
  'dome',
  'switch',
  'flats',
  'flat',
  'pins',
  'settings',
  'about',
];

/** The order to show: the user's own, or the default for one that was never touched. */
export function effectiveNavOrder(stored) {
  if (!Array.isArray(stored) || stored.length === 0) return DEFAULT_ORDER;
  const untouched =
    stored.length === FORMER_DEFAULT_ORDER.length &&
    stored.every((id, index) => id === FORMER_DEFAULT_ORDER[index]);
  if (untouched) return DEFAULT_ORDER;
  // Sorted before there was an overview: it comes first, the rest stays as it is
  return stored.includes('overview') ? stored : ['overview', ...stored];
}

/** Sorts entries by an order of ids; entries it does not know keep their place at the end. */
export function sortNavItems(items, order) {
  const rank = (item) => {
    const index = order.indexOf(item.id);
    return index === -1 ? order.length : index;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** Fills the slots of the bar; the last one is the "More" button unless everything fits. */
export function splitNavItems(items, slots) {
  if (items.length <= slots) return { bar: items, more: [] };
  return { bar: items.slice(0, slots - 1), more: items.slice(slots - 1) };
}

const MIN_SLOTS_UPRIGHT = 5;
const MIN_SLOTS_SIDEWAYS = 4;
const SLOT_WIDTH = 84;
const SLOT_HEIGHT = 76;

/** How many slots the bar has: across the width, or down the height of the sidebar. */
export function navSlots({ width, height }, isLandscape) {
  return isLandscape
    ? Math.max(MIN_SLOTS_SIDEWAYS, Math.floor(height / SLOT_HEIGHT))
    : Math.max(MIN_SLOTS_UPRIGHT, Math.floor(width / SLOT_WIDTH));
}

/** Whether an entry stands for the page that is open. The atlas lies over any page. */
export function isNavItemActive(item, path, atlasOpen) {
  if (item.id === 'skyview') return atlasOpen;
  if (atlasOpen || !item.to) return false;
  if (item.id === 'equipment' && path === '/') return true;
  return path === item.to || path.startsWith(`${item.to}/`);
}
