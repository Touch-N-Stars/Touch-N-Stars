import { computed } from 'vue';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { useSettingsStore } from '@/store/settingsStore';

/** The navigation with four areas. The simple mode has its own short list and wins. */
export function useAreaNavigation() {
  const settingsStore = useSettingsStore();
  const { active: simpleModeActive } = useSimpleMode();
  const active = computed(() => settingsStore.areaNavigation === true && !simpleModeActive.value);
  return { active };
}
