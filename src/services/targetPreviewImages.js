// Sky images for the target previews in the sequence and the SkyAtlas. Loaded one after the other, so a plan with
// many targets does not flood NINA, and kept for the session, because the previews are mounted
// again whenever an editor or the page is opened.
import apiService from '@/services/apiService';
import { imageHasContent } from '@/utils/imageContent';

const SIZE_PX = 400;
const MAX_IMAGES = 24;
// A request without an answer would hold up every preview behind it.
const TIMEOUT_MS = 15_000;
// After a timeout the survey is most likely out of reach (no internet at the rig): go straight to
// NINA's cache for a while instead of waiting again for every target.
const SURVEY_PAUSE_MS = 60_000;

const images = new Map();
let queue = Promise.resolve();
let surveyPausedUntil = 0;

// url is '' when there is no image
async function fetchImage({ raDeg, decDeg, fovDeg }, useCache, signal) {
  const request = new AbortController();
  const abort = () => request.abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, TIMEOUT_MS);
  signal.addEventListener('abort', abort);

  let url = '';
  try {
    url = await apiService.searchTargetPic(
      SIZE_PX,
      SIZE_PX,
      fovDeg,
      raDeg,
      decDeg,
      useCache,
      request.signal
    );
    if (await imageHasContent(url)) return { url, timedOut: false };
  } catch {
    // Not reachable, given up, or the answer is no image.
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
  if (url) URL.revokeObjectURL(url);
  return { url: '', timedOut };
}

async function load(key, position, signal) {
  if (signal.aborted) return '';
  if (images.has(key)) return images.get(key);
  // The survey image covers the whole sky but needs internet. NINA's own sky cache works without,
  // though only for what was downloaded before.
  let url = '';
  if (Date.now() >= surveyPausedUntil) {
    const survey = await fetchImage(position, false, signal);
    url = survey.url;
    if (survey.timedOut) surveyPausedUntil = Date.now() + SURVEY_PAUSE_MS;
  }
  if (!url && !signal.aborted) url = (await fetchImage(position, true, signal)).url;
  if (!url) return '';
  images.set(key, url);
  if (images.size > MAX_IMAGES) {
    const [oldest] = images.keys();
    URL.revokeObjectURL(images.get(oldest));
    images.delete(oldest);
  }
  return url;
}

/**
 * Object URL of the sky around a position, '' when there is none. The URL belongs to this module;
 * do not revoke it. Abort the signal once the preview is gone: it gives up its place in the queue
 * and a request that is already running.
 */
export function loadTargetPreviewImage(position, signal) {
  const { raDeg, decDeg, fovDeg } = position;
  const key = [raDeg.toFixed(4), decDeg.toFixed(4), fovDeg.toFixed(3)].join('|');
  if (images.has(key)) return Promise.resolve(images.get(key));
  const result = queue.then(() => load(key, position, signal));
  queue = result.catch(() => {});
  return result;
}
