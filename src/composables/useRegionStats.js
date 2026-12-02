import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';
import apiService from '@/services/apiService';
import {
  REGION_STATS_DEBOUNCE_MS,
  loupeFractionRegion,
  regionStatsErrorCode,
} from '@/utils/rawImage/regionStats';

/**
 * Statistics of the loupe's region, measured by the plugin on the full-resolution raw data.
 *
 * The region goes out as fractions of the frame, so nothing else (histogram panel, raw header)
 * has to be loaded first: the loupe alone asks for the numbers. A reply cannot be checked
 * against the frame on screen directly, so the first reply after a new image is bound to that
 * image (its imageId), and replies with another imageId are dropped until the next image. A
 * 404/405 or plugin 1.6.4.0's pixel-only route hides the feature for the page's lifetime.
 *
 * @param {() => string|null} imageUrl  URL of the image on screen; a new URL is a new image
 * @param {() => object|null} source    raw-data source, same as for useRawStretch
 * @param {() => { active: boolean, region: object|null }} loupe  state emitted by ZoomableImage
 * @param {{ enabled?: () => boolean, debounceMs?: number }} options  enabled: nothing is
 *        requested while it is false
 * @returns {{ panel: import('vue').ComputedRef<object|null> }} what the loupe overlay shows:
 *          { status, stats, region }; null hides it (loupe off or not yet placed, older plugin)
 */
export function useRegionStats(imageUrl, source, loupe, options = {}) {
  const debounceMs = options.debounceMs ?? REGION_STATS_DEBOUNCE_MS;
  const enabled = options.enabled ?? (() => true);

  const unsupported = ref(false);
  const loading = ref(false);
  const errorCode = ref(null);
  // Last accepted reply for the image on screen, and the imageId that image is bound to.
  const result = shallowRef(null);
  let boundImageId = null;

  // A new image starts unbound and without numbers; its loupe position is measured again.
  watch(
    () => toValue(imageUrl),
    () => {
      boundImageId = null;
      result.value = null;
    }
  );

  const available = computed(
    () =>
      !unsupported.value &&
      !!toValue(enabled) &&
      !!toValue(loupe)?.active &&
      !!toValue(source) &&
      !!toValue(imageUrl)
  );

  const request = computed(() => {
    if (!available.value) return null;
    const region = loupeFractionRegion(toValue(loupe).region);
    if (!region) return null;
    return { url: toValue(imageUrl), source: toValue(source), region };
  });

  let timer = null;
  let controller = null;
  let sequence = 0;

  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    controller?.abort();
    controller = null;
    loading.value = false;
  };

  const send = async (req) => {
    const id = ++sequence;
    controller = new AbortController();
    const { signal } = controller;
    loading.value = true;
    try {
      const reply = await apiService.getRawRegionStats(req.source, req.region, signal);
      if (id !== sequence || signal.aborted || req.url !== toValue(imageUrl)) return;
      // The backend may already hold a newer frame than the one on screen; once the image is
      // bound, replies for another frame are not shown. The numbers of the previous position
      // go too, since they no longer match where the loupe is; the new image follows shortly
      // and is measured then.
      if (boundImageId === null) boundImageId = reply?.imageId ?? null;
      else if (reply?.imageId !== boundImageId) {
        result.value = null;
        return;
      }
      result.value = reply;
      errorCode.value = null;
    } catch (error) {
      if (id !== sequence || signal.aborted || error?.name === 'CanceledError') return;
      const code = regionStatsErrorCode(error);
      if (code === 'unsupported') {
        unsupported.value = true;
      } else {
        if (code === 'error') console.warn('[RegionStats] request failed', error);
        errorCode.value = code;
      }
    } finally {
      if (id === sequence) {
        loading.value = false;
        controller = null;
      }
    }
  };

  // While the loupe moves, every change restarts the timer and aborts a running request, so
  // only the position the finger rests on is measured.
  watch(
    () => JSON.stringify(request.value),
    () => {
      cancel();
      sequence++;
      const req = request.value;
      if (!req) return;
      errorCode.value = null;
      loading.value = true;
      timer = setTimeout(() => {
        timer = null;
        send(req);
      }, debounceMs);
    },
    { immediate: true }
  );

  onScopeDispose(cancel);

  const panel = computed(() => {
    if (!request.value) return null;
    let status = 'idle';
    if (errorCode.value) status = errorCode.value;
    else if (loading.value) status = 'loading';
    else if (result.value) status = 'ready';
    return {
      status,
      // Kept while the next request runs, so the numbers do not flicker during a drag.
      stats: result.value?.stats ?? null,
      region: result.value?.region ?? null,
    };
  });

  return { panel };
}
