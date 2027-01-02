// The picture on the overview together with the history entry it belongs to. Both change at once:
// a new picture that is still loading, or does not load, never lends its values to the old one.
import { ref, watch } from 'vue';
import { apiStore } from '@/store/store';
import { useImagetStore } from '@/store/imageStore';

/** @param picture ref of latestPicture(): { index, entry, atMs } or null */
export function useShownPicture(picture) {
  const store = apiStore();
  const imageStore = useImagetStore();

  // { url, index, entry, atMs }
  const shown = ref(null);
  const loading = ref(false);
  const failed = ref(false);
  let generation = 0;

  // One at a time, the newest request wins; the old picture stays until the new one is there.
  async function load() {
    const own = ++generation;
    const wanted = picture.value;
    failed.value = false;
    if (!wanted) {
      shown.value = null;
      loading.value = false;
      return;
    }
    loading.value = true;
    const url = await imageStore.getImageByIndex(wanted.index);
    if (own !== generation) return;
    loading.value = false;
    if (url) shown.value = { ...wanted, url };
    else failed.value = true;
  }

  watch(() => picture.value?.index ?? null, load, { immediate: true });
  // The connection was the likely reason; do not wait for the next picture
  watch(
    () => store.isBackendReachable,
    (reachable) => {
      if (reachable && failed.value) load();
    }
  );

  return { shown, loading, failed, reload: load };
}
