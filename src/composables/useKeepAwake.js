// The one place that keeps the screen on: while the user's setting asks for it, and by itself
// while somebody works at the telescope and reads the screen without touching it.
import { computed, onScopeDispose, reactive, ref, toValue, watch } from 'vue';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { useSettingsStore } from '@/store/settingsStore';

// Ids of the running requests, see useKeepAwakeWhile()
const requests = reactive(new Set());

/** Android and iOS always; a browser only on a secure page (https or localhost). */
export async function isKeepAwakeSupported() {
  try {
    return Boolean((await KeepAwake.isSupported())?.isSupported);
  } catch (error) {
    console.warn('KeepAwake support check failed:', error);
    return false;
  }
}

/**
 * Applies the setting and the requests to the device. Mounted once, in App.vue, and does not wait
 * for the backend: the screen has to stay on while the app is still looking for the rig, too.
 */
export function useKeepAwake() {
  const settingsStore = useSettingsStore();
  const wanted = computed(() => settingsStore.keepAwakeEnabled || requests.size > 0);
  const supported = isKeepAwakeSupported();

  // One call after the other, so quick changes cannot overtake each other
  let queue = Promise.resolve();
  watch(
    wanted,
    (on) => {
      queue = queue.then(async () => {
        if (!(await supported)) return;
        try {
          // "Off" is sent at the start as well: after a page reload the window still has the old state
          await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep());
        } catch (error) {
          console.warn('KeepAwake failed:', error);
        }
      });
    },
    { immediate: true }
  );
}

/** Keeps the screen on while `active` (ref or getter) is true and the component is mounted. */
export function useKeepAwakeWhile(active) {
  const id = Symbol('keep-awake');
  watch(
    () => Boolean(toValue(active)),
    (on) => (on ? requests.add(id) : requests.delete(id)),
    { immediate: true }
  );
  onScopeDispose(() => requests.delete(id));
}

/**
 * Keeps the screen on for `ms` after each call of the returned function: for a page that may stay
 * open all night but is only worked with now and then.
 */
export function useKeepAwakeAfter(ms) {
  const active = ref(false);
  let timer = null;
  useKeepAwakeWhile(active);
  onScopeDispose(() => clearTimeout(timer));
  return () => {
    active.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => (active.value = false), ms);
  };
}
