import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';
import apiService from '@/services/apiService';
import { useHistogramStore } from '@/store/histogramStore';
import {
  REGION_STATS_DEBOUNCE_MS,
  loupeSourceRegion,
  regionStatsErrorCode,
} from '@/utils/rawImage/regionStats';

/**
 * Statistics of the loupe's region, measured by the plugin on the full-resolution raw data.
 *
 * Needs the raw-image entry of the image on screen (histogramStore): its header gives the
 * frame size for the coordinate mapping and the imageId a reply must match. So it only runs
 * while the histogram panel has loaded real raw data, never for the JPEG fallback of an older
 * plugin. A 404/405 from the region route hides the feature for the rest of the page's life.
 *
 * @param {() => string|null} imageUrl  URL of the image on screen (histogramStore key)
 * @param {() => object|null} source    raw-data source, same as for useRawStretch
 * @param {() => { active: boolean, region: object|null }} loupe  state emitted by ZoomableImage
 * @param {{ enabled?: () => boolean, debounceMs?: number }} options  enabled: whether the
 *        panel that shows the numbers is open; nothing is requested while it is not
 * @returns {{ panel: import('vue').ComputedRef<object|null> }} what HistogramChart shows;
 *          null hides the region section
 */
export function useRegionStats(imageUrl, source, loupe, options = {}) {
  const histogramStore = useHistogramStore();
  const debounceMs = options.debounceMs ?? REGION_STATS_DEBOUNCE_MS;
  const enabled = options.enabled ?? (() => true);

  const unsupported = ref(false);
  const loading = ref(false);
  const errorCode = ref(null);
  // Last accepted reply; shown only while its imageId is the one on screen.
  const result = shallowRef(null);

  const entry = computed(() => histogramStore.getEntry(toValue(imageUrl)));
  const rawMeta = computed(() => {
    const e = entry.value;
    return e?.status === 'ready' && e.meta && !e.meta.displayImage ? e.meta : null;
  });

  const available = computed(
    () =>
      !unsupported.value &&
      !!toValue(enabled) &&
      !!toValue(loupe)?.active &&
      !!toValue(source) &&
      !!rawMeta.value
  );

  const request = computed(() => {
    if (!available.value) return null;
    const meta = rawMeta.value;
    const rect = loupeSourceRegion(toValue(loupe).region, meta.sourceWidth, meta.sourceHeight);
    if (!rect) return null;
    return { url: toValue(imageUrl), imageId: meta.imageId, source: toValue(source), rect };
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
      const reply = await apiService.getRawRegionStats(req.source, req.rect, signal);
      if (id !== sequence || signal.aborted) return;
      // A newer frame may have replaced the one this request was made for, on the backend or
      // on screen. Only a reply for the frame on screen is shown.
      if (reply?.imageId !== rawMeta.value?.imageId || reply?.imageId !== req.imageId) return;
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
    if (!available.value) return null;
    const meta = rawMeta.value;
    const current = result.value?.imageId === meta.imageId ? result.value : null;
    let status = 'idle';
    if (errorCode.value) status = errorCode.value;
    else if (loading.value) status = 'loading';
    else if (current) status = 'ready';
    return {
      status,
      channels: meta.channels,
      // Kept while the next request runs, so the numbers do not flicker during a drag.
      stats: current?.stats ?? null,
      region: current?.region ?? null,
    };
  });

  return { panel };
}
