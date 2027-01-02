// The navigation with four areas (settingsStore.areaNavigation): the night, the sky, the plan and
// everything that belongs to the rig. Pure helpers, no Vue, no stores.
import { DEVICES } from '@/utils/deviceSheets';
import { NAV_GROUPS } from '@/utils/navItems';

export const NAV_AREAS = [
  { id: 'overview', labelKey: 'nav.today', to: '/overview' },
  { id: 'skyview', labelKey: 'nav.sky', to: '/' },
  { id: 'sequence', labelKey: 'nav.plan', to: '/sequence' },
  { id: 'rig', labelKey: 'nav.rig', to: '/rig' },
];

/** The area a page belongs to. Whatever has no area of its own is reached from the rig page. */
export function areaOfPath(path) {
  const own = NAV_AREAS.find(({ to }) => to !== '/' && (path === to || path.startsWith(`${to}/`)));
  return own?.id ?? 'rig';
}

const DEVICE_IDS = new Set(DEVICES.map(({ id }) => id));
// The rig page has a row of its own for connecting and choosing devices
const EQUIPMENT_ID = 'equipment';
const AREA_IDS = new Set(NAV_AREAS.map(({ id }) => id));

/**
 * What the rig page lists besides the devices: every other navigation entry, also hidden ones, so
 * nothing gets lost with the four areas.
 * @returns {{ tools: object[], system: object[] }}
 */
export function rigEntries(items) {
  const rest = items.filter(
    ({ id }) => !DEVICE_IDS.has(id) && !AREA_IDS.has(id) && id !== EQUIPMENT_ID
  );
  const rank = ({ group }) => NAV_GROUPS.indexOf(group);
  return {
    tools: rest.filter(({ group }) => group !== 'system').sort((a, b) => rank(a) - rank(b)),
    system: rest.filter(({ group }) => group === 'system'),
  };
}
