import { computed, watchEffect } from 'vue';
import { applySystemBars } from '@/services/systemBars';
import { useSettingsStore } from '@/store/settingsStore';

/**
 * The red light mode that keeps the eyes adapted to the dark. The colors are turned red by two
 * layers over the whole page (`:root.red-light` in tailwind.css), so no component has to know.
 */
export function useRedLight() {
  const settingsStore = useSettingsStore();
  const redLight = computed({
    get: () => settingsStore.redLight === true,
    set: (on) => (settingsStore.redLight = Boolean(on)),
  });
  return { redLight };
}

/** Applies the mode to the page. Mounted once, in App.vue. */
export function useRedLightClass() {
  const { redLight } = useRedLight();
  watchEffect(() => {
    document.documentElement.classList.toggle('red-light', redLight.value);
    applySystemBars(redLight.value);
  });
}
