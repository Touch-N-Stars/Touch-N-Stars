import { computed } from 'vue';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { usePluginStore } from '@/store/pluginStore';
import { useAreaNavigation } from '@/composables/useAreaNavigation';
import { useOrientation } from '@/composables/useOrientation';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { NAV_AREAS } from '@/utils/navAreas';
import { isHiddenInSimpleMode, simpleNavOrder } from '@/utils/simpleMode';
import {
  CORE_NAV_ITEMS,
  effectiveNavOrder,
  navSlots,
  pluginNavGroup,
  sortNavItems,
  splitNavItems,
} from '@/utils/navItems';

/** Every navigation entry this rig has, in the user's order and including hidden ones. */
export function useAllNavItems() {
  const store = apiStore();
  const settingsStore = useSettingsStore();
  const pluginStore = usePluginStore();

  return computed(() => {
    const plugins = pluginStore.navigationItems.flatMap(({ pluginId, title, path, icon }) => {
      const plugin = pluginStore.plugins.find((p) => p.id === pluginId);
      if (!plugin?.enabled || (plugin.isPins && !store.isPINS)) return [];
      return {
        id: `plugin-${pluginId}`,
        label: title,
        to: path,
        icon,
        group: pluginNavGroup(plugin),
      };
    });
    const core = CORE_NAV_ITEMS.filter(({ id }) => id !== 'pins' || store.isPINS);
    return sortNavItems([...core, ...plugins], effectiveNavOrder(settingsStore.navbar?.itemOrder));
  });
}

/**
 * The entries of the bar and of the "More" menu. An entry keeps its place while its device is
 * disconnected and only says so, so nothing moves away under the finger.
 */
export function useNavItems() {
  const store = apiStore();
  const settingsStore = useSettingsStore();
  const { isLandscape, orientation } = useOrientation();
  const { active: simpleModeActive } = useSimpleMode();
  const { active: areaNavigation } = useAreaNavigation();
  const allItems = useAllNavItems();

  // Joined to a string: the polled device infos are replaced all the time, and an unchanged
  // string keeps the bar from rendering again.
  const disconnectedIds = computed(() =>
    Object.entries({
      camera: store.cameraInfo,
      autofocus: store.focuserInfo,
      mount: store.mountInfo,
      dome: store.domeInfo,
      flat: store.flatdeviceInfo,
      switch: store.switchInfo,
      filter: store.filterInfo,
      rotator: store.rotatorInfo,
      guider: store.guiderInfo,
    })
      .filter(([, info]) => !info?.Connected)
      .map(([id]) => id)
      .join()
  );

  // The simple mode has its own short list and leaves the user's sorting alone.
  const simpleItems = computed(() =>
    [{ id: 'home', labelKey: 'nav.home', to: '/start' }, ...allItems.value]
      .filter(({ id }) => !isHiddenInSimpleMode(id))
      .sort((a, b) => simpleNavOrder(a.id) - simpleNavOrder(b.id))
      .map((item) => {
        if (item.id === 'sequence') return { ...item, labelKey: 'nav.plan' };
        // The atlas opens over the home page, so closing it lands there
        if (item.id === 'skyview') return { ...item, labelKey: 'nav.target', to: '/start' };
        return item;
      })
  );

  const split = computed(() => {
    if (simpleModeActive.value) return { bar: simpleItems.value, more: [] };
    if (areaNavigation.value) return { bar: NAV_AREAS, more: [] };
    const offline = disconnectedIds.value.split(',');
    const hidden = settingsStore.navbar?.hiddenItems ?? [];
    const items = allItems.value
      .filter(({ id }) => !hidden.includes(id))
      .map((item) => ({ ...item, disconnected: offline.includes(item.id) }));
    return splitNavItems(items, navSlots(orientation.value, isLandscape.value));
  });

  return {
    barItems: computed(() => split.value.bar),
    moreItems: computed(() => split.value.more),
    simpleModeActive,
    areaNavigation,
  };
}
