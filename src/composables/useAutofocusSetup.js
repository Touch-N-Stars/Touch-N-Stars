import { computed } from 'vue';
import { useHocusFocusStore } from '@/store/hocusFocusStore';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';

/**
 * Whether the autofocus still has to be set up for this telescope. Offered until the assistant was
 * finished for this profile on this device, and only with Hocus Focus, which brings the assistant.
 */
export function useAutofocusSetup() {
  const store = apiStore();
  const hfStore = useHocusFocusStore();
  const settingsStore = useSettingsStore();

  const setupNeeded = computed(
    () =>
      hfStore.available === true &&
      store.focuserInfo.Connected &&
      !settingsStore.simpleMode?.afSetupProfiles?.includes(store.profileInfo?.Id)
  );
  const markSetUp = () => settingsStore.markAutofocusSetUp(store.profileInfo?.Id);

  return { setupNeeded, markSetUp };
}
