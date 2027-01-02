import { defineStore } from 'pinia';
import apiService from '@/services/apiService';
import liveState from '@/services/rig/liveState';
import { apiStore } from '@/store/store';
import { useSettingsStore } from './settingsStore';
import { useHistogramStore } from './histogramStore';
import { historyEntryKey, thumbnailCacheKey } from '@/utils/imageHistoryUtils';

// Deliberately a plain module-level Map instead of Pinia state: nothing renders the
// cache itself, and keeping it out of the store avoids Vue proxying every blob entry.
// Insertion order gives us LRU eviction for free.
const thumbnailCache = new Map(); // `${imageType}:${typeIdx}` -> object URL
const THUMBNAIL_CACHE_LIMIT = 300;

// Identity of the image NINA currently holds as prepared image, plus the request
// parameters it was loaded with. The statistics describe whatever was prepared last
// (snapshot or sequence frame), and their float values differ for every frame, so an
// unchanged fingerprint means re-downloading would return the very same picture.
// Returns null when the backend cannot tell, which makes callers load as before.
async function fetchPreparedImageFingerprint(quality, scale) {
  // v3 names every picture.
  const id = liveState.delivered('images')?.prepared?.id;
  if (id) return [id, quality, scale].join('|');
  try {
    const response = await apiService.getPreparedImageStatistics();
    const stats = response?.Success ? response.Response : null;
    if (!stats || stats.Mean === undefined || stats.StDev === undefined) return null;
    const { Mean, StDev, Median, MedianAbsoluteDeviation, Min, Max } = stats;
    return [Mean, StDev, Median, MedianAbsoluteDeviation, Min, Max, quality, scale].join('|');
  } catch {
    return null;
  }
}

export const useImagetStore = defineStore('imageStore', {
  state: () => ({
    imageData: null,
    captureStatsFull: null,
    isImageFetching: false,
    isSequenceImageFetching: false,
    pendingFetch: false,
    // Fingerprint of the prepared image currently shown in imageData, see
    // fetchPreparedImageFingerprint(). null = unknown, always reload.
    preparedImageFingerprint: null,
    // History entries deleted from disk in this session, keyed by historyEntryKey().
    // The 2 s poll keeps delivering them until the backend flags them, so the list
    // view needs this to hide them immediately and permanently.
    deletedHistoryKeys: new Set(),
    // Counts up whenever the places in the history mean other images, see forgetHistoryPictures().
    historyPlaces: 0,
    lastImage: {
      index: 0,
      quality: 0,
      resize: false,
      scale: 0,
      image: null,
    },
  }),
  actions: {
    calcScale() {
      const settingsStore = useSettingsStore();
      const store = apiStore();
      const cameraWidth = store.profileInfo?.FramingAssistantSettings?.CameraWidth;
      const cameraHeight = store.profileInfo?.FramingAssistantSettings?.CameraHeight;
      const maxDimension = Math.max(cameraWidth, cameraHeight);
      const maxDimensionSetting = settingsStore.camera.maxDimension;
      const scale = maxDimension > maxDimensionSetting ? maxDimensionSetting / maxDimension : 100;
      console.log(
        `[ImageStore] Calculated scale: ${scale}% for camera size ${cameraWidth}x${cameraHeight}`
      );
      return scale;
    },

    async getImage() {
      if (this.isImageFetching) {
        console.log('[ImageStore] getImage: skip — fetch in progress, queueing pending re-fetch');
        this.pendingFetch = true;
        return;
      }
      const settingsStore = useSettingsStore();
      const quality = settingsStore.camera.imageQuality;
      const scale = this.calcScale();
      const resize = scale < 1;
      this.isImageFetching = true;
      const fetchStartTime = Date.now();

      try {
        // Wait if another fetch is in progress
        if (this.isSequenceImageFetching) {
          console.log('[ImageStore] Waiting for getImageByIndex() to complete...');
          await new Promise((resolve) => {
            const interval = setInterval(() => {
              if (!this.isSequenceImageFetching) {
                clearInterval(interval);
                resolve();
              }
            }, 100);
            setTimeout(() => {
              clearInterval(interval);
              resolve();
            }, 15000);
          });
        }

        console.log(
          `[ImageStore] ImageStore.getImage: Fetching image with quality: ${quality}, resize: ${resize}, scale: ${scale}`
        );
        // Taken before the download: if a newer frame lands in between, the stored
        // fingerprint is the older one and the next comparison reloads - never the
        // other way round.
        const fingerprint = await fetchPreparedImageFingerprint(quality, scale);
        const imageResponse = await apiService.getImagePrepared(quality, resize, scale);

        console.log('[ImageStore] Image fetched from API', imageResponse.data);
        console.log(
          '[ImageStore] getImage: response type =',
          imageResponse?.data?.type,
          'size =',
          imageResponse?.data?.size
        );

        const imageBlob = imageResponse?.data;
        const responseType = imageBlob?.type ?? '';
        const isJsonResponse = responseType.startsWith('application/json');
        // A request aborted by pauseApp() resolves without a Blob. The old image must
        // only be released once a new one exists, otherwise imageData keeps pointing
        // at a revoked URL and the camera page stays blank.
        if (imageBlob instanceof Blob && !isJsonResponse) {
          const newImageUrl = URL.createObjectURL(imageBlob);
          if (this.imageData) {
            URL.revokeObjectURL(this.imageData);
            // Clean up old image from histogram store
            const histogramStore = useHistogramStore();
            histogramStore.clearImageCache(this.imageData);
          }
          // First: whoever watches imageData asks which picture it is
          this.preparedImageFingerprint = fingerprint;
          this.imageData = newImageUrl;
          const store = apiStore();
          if (store.isPINS) {
            store.fetchLastImageStats();
          }
          const isValid = await this.validateImage(newImageUrl);
          if (!isValid) {
            console.warn(
              '[ImageStore] getImage: validation failed, clearing imageData to avoid stuck broken blob'
            );
            URL.revokeObjectURL(newImageUrl);
            const histogramStore = useHistogramStore();
            histogramStore.clearImageCache(newImageUrl);
            if (this.imageData === newImageUrl) {
              this.imageData = null;
              this.preparedImageFingerprint = null;
            }
          }
        } else {
          console.log(
            '[ImageStore] getImage: no image in response (JSON or aborted), imageData unchanged'
          );
        }
      } catch (error) {
        console.error('[ImageStore] Error fetching information:', error);
      } finally {
        // Ensure isImageFetching is true for at least 1 second
        const elapsedTime = Date.now() - fetchStartTime;
        const minDuration = 1000; // 1 second in milliseconds
        if (elapsedTime < minDuration) {
          await new Promise((resolve) => setTimeout(resolve, minDuration - elapsedTime));
        }
        this.isImageFetching = false;
        if (this.pendingFetch) {
          console.log('[ImageStore] getImage: pending fetch triggered, re-running');
          this.pendingFetch = false;
          this.getImage();
        }
      }
    },

    // Asks the backend for the prepared image's fingerprint first and only downloads
    // when it differs from the shown one. Used on resume (IMAGE-PREPARED events may
    // have been missed while backgrounded) and for IMAGE-PREPARED itself, which the
    // backend also sends again after every channel reconnect.
    async refreshImageIfChanged() {
      if (this.imageData && this.preparedImageFingerprint && !this.isImageFetching) {
        const settingsStore = useSettingsStore();
        const fingerprint = await fetchPreparedImageFingerprint(
          settingsStore.camera.imageQuality,
          this.calcScale()
        );
        if (fingerprint && fingerprint === this.preparedImageFingerprint) {
          console.log('[ImageStore] refreshImageIfChanged: prepared image unchanged, skipping');
          return;
        }
      }
      return this.getImage();
    },

    async getImageByIndex(index, retryCount = 0) {
      console.log(`[ImageStore] ImageStore.getImageByIndex: Getting image by index: ${index}`);
      const settingsStore = useSettingsStore();
      const quality = settingsStore.camera.imageQuality;
      const scale = this.calcScale();

      // check cache
      if (this.lastImage.image && index === this.lastImage.index) {
        console.log('[ImageStore] lastImage from cache');
        const isValid = await this.validateImage(this.lastImage.image);
        if (!isValid) {
          console.warn('[ImageStore] Cached image is corrupted, fetching new image');
          if (this.lastImage.image) {
            URL.revokeObjectURL(this.lastImage.image);
          }
          this.lastImage.image = null;
          // Nur einmal retry beim Cache
          if (retryCount < 1) {
            return this.getImageByIndex(index, retryCount + 1);
          } else {
            console.error('[ImageStore] Max retries reached for cached image');
            return null;
          }
        }
        return this.lastImage.image;
      }

      this.isSequenceImageFetching = true;
      const places = this.historyPlaces;
      try {
        // Wait if another fetch is in progress
        if (this.isImageFetching) {
          console.log('[ImageStore] Waiting for getImage() to complete...');
          await new Promise((resolve) => {
            const interval = setInterval(() => {
              if (!this.isImageFetching) {
                clearInterval(interval);
                resolve();
              }
            }, 100);
            setTimeout(() => {
              clearInterval(interval);
              resolve();
            }, 15000);
          });
        }

        // Load image from API
        console.log('[ImageStore] Loding sequneceimage from API...');
        const result = await apiService.getSequenceImage(index, quality, true, scale);
        if (result.status !== 200) {
          console.error('[ImageStore] Unknown error: Check NINA Logs for more information');
          return null;
        }
        const blob = result.data;

        // Prüfe ob der Blob gültig ist
        if (!blob || blob.size === 0) {
          console.error('[ImageStore] Received empty blob from API');
          return null;
        }

        const imageUrl = URL.createObjectURL(blob);

        // Warte kurz, damit der Browser den Blob prozessieren kann
        await new Promise((resolve) => setTimeout(resolve, 50));

        // Valid new image
        const isValid = await this.validateImage(imageUrl);
        if (!isValid) {
          console.error('[ImageStore] Fetched sequneceimage is corrupted');
          // Gebe neue URL frei wenn ungültig
          URL.revokeObjectURL(imageUrl);

          // Verhindere Endlosschleife - max 2 Versuche
          if (retryCount < 2) {
            console.log(`[ImageStore] Retrying... (attempt ${retryCount + 1}/2)`);
            await new Promise((resolve) => setTimeout(resolve, 100));
            return this.getImageByIndex(index, retryCount + 1);
          } else {
            console.error('[ImageStore] Max retries reached, image validation failed');
            return null;
          }
        }

        // By now this is the place of another image.
        if (places !== this.historyPlaces) {
          URL.revokeObjectURL(imageUrl);
          return null;
        }

        // Gebe alte cached URL frei bevor neue gespeichert wird
        if (this.lastImage.image && this.lastImage.image !== imageUrl) {
          URL.revokeObjectURL(this.lastImage.image);
          // Clean up old image from histogram store
          const histogramStore = useHistogramStore();
          histogramStore.clearImageCache(this.lastImage.image);
        }

        // Save to cache
        this.lastImage.scale = scale;
        this.lastImage.quality = quality;
        this.lastImage.index = index;
        this.lastImage.image = imageUrl;

        return imageUrl;
      } catch (error) {
        console.error(
          `[ImageStore] An error happened while getting image with index ${index}`,
          error.message
        );
        return null;
      } finally {
        this.isSequenceImageFetching = false;
      }
    },

    async getThumbnailByIndex(index, imageType = null) {
      try {
        const blob = await apiService.getSequenceThumbnail(index, imageType);
        const imageUrl = URL.createObjectURL(blob);
        return imageUrl;
      } catch (error) {
        console.error(
          `[ImageStore] An error happened while getting image with index ${index}`,
          error.message
        );
        return null;
      }
    },

    /**
     * Thumbnail lookup backed by an LRU cache, so switching tabs or filters in the
     * image history does not re-download what was already fetched.
     */
    async getCachedThumbnail(typeIdx, imageType = null) {
      const key = thumbnailCacheKey(typeIdx, imageType);

      const cached = thumbnailCache.get(key);
      if (cached) {
        // Re-insert to move the entry to the most-recently-used end.
        thumbnailCache.delete(key);
        thumbnailCache.set(key, cached);
        return cached;
      }

      const places = this.historyPlaces;
      const imageUrl = await this.getThumbnailByIndex(typeIdx, imageType);
      // By now this is the place of another image.
      if (imageUrl && places !== this.historyPlaces) {
        URL.revokeObjectURL(imageUrl);
        return null;
      }
      // A miss is not cached: a just-saved image may not be ready on the backend yet
      // and has to stay retryable.
      if (!imageUrl) return null;

      thumbnailCache.set(key, imageUrl);
      while (thumbnailCache.size > THUMBNAIL_CACHE_LIMIT) {
        const oldestKey = thumbnailCache.keys().next().value;
        URL.revokeObjectURL(thumbnailCache.get(oldestKey));
        thumbnailCache.delete(oldestKey);
      }

      return imageUrl;
    },

    clearThumbnailCache() {
      thumbnailCache.forEach((url) => URL.revokeObjectURL(url));
      thumbnailCache.clear();
    },

    /** What is cached by the place in the image history: they mean other images from now on. */
    forgetHistoryPictures() {
      this.historyPlaces++;
      this.clearThumbnailCache();
      if (this.lastImage.image) URL.revokeObjectURL(this.lastImage.image);
      this.lastImage.image = null;
    },

    /**
     * Deletes the file behind a history entry on the rig and hides the entry locally.
     * `absIdx` addresses store.imageHistoryInfo, `typeIdx`/`imageType` address the
     * Advanced API (see buildTypeIndexMap). Throws when the backend refuses.
     */
    async deleteHistoryImage({ absIdx, entry }) {
      if (!entry?.Id) throw new Error('History entry has no id');
      const response = await apiService.deleteHistoryImage(entry.Id, entry.Filename ?? null);
      if (response?.Success === false) {
        throw new Error(response?.Error || 'Image could not be deleted');
      }

      this.deletedHistoryKeys.add(historyEntryKey(absIdx, entry));

      // The full-resolution cache may hold exactly this image; a later tap on a
      // neighbouring tile must not be served a file that is gone.
      if (this.lastImage.image && this.lastImage.index === absIdx) {
        URL.revokeObjectURL(this.lastImage.image);
        const histogramStore = useHistogramStore();
        histogramStore.clearImageCache(this.lastImage.image);
        this.lastImage.image = null;
      }

      return response;
    },

    async validateImage(imageUrl) {
      return new Promise((resolve) => {
        if (!imageUrl) {
          console.error('[ImageStore] No imageUrl provided for validation');
          resolve(false);
          return;
        }

        const img = new Image();
        let resolved = false;

        const cleanup = () => {
          // Entferne Event-Listener und setze src zurück um Speicher freizugeben
          img.onload = null;
          img.onerror = null;
          img.src = '';
        };

        img.onload = () => {
          if (!resolved) {
            resolved = true;
            // Prüfe ob das Bild eine gültige Größe hat
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              console.log(
                '[ImageStore] Image is valid',
                `${img.naturalWidth}x${img.naturalHeight}`
              );
              cleanup();
              resolve(true);
            } else {
              console.error('[ImageStore] Image loaded but has invalid dimensions');
              cleanup();
              resolve(false);
            }
          }
        };

        img.onerror = (error) => {
          if (!resolved) {
            resolved = true;
            console.error('[ImageStore] Image is corrupted or invalid', error);
            cleanup();
            resolve(false);
          }
        };

        // Setze src erst nach event listeners
        try {
          img.src = imageUrl;
        } catch (error) {
          console.error('[ImageStore] Failed to set image src', error);
          cleanup();
          resolved = true;
          resolve(false);
        }

        // Timeout nach 10 Sekunden für den Fall, dass das Bild nicht lädt
        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            console.error('[ImageStore] Image loading timeout after 10s');
            cleanup();
            resolve(false);
          }
        }, 10000);
      });
    },

    clearImageCache() {
      if (this.imageData) {
        // Clean up from histogram store
        const histogramStore = useHistogramStore();
        histogramStore.clearImageCache(this.imageData);
      }
      this.imageData = null;
      this.preparedImageFingerprint = null;
      this.isImageFetching = false;
      this.isSequenceImageFetching = false;
      this.pendingFetch = false;
      this.lastImage.index = 0;
      this.lastImage.image = null;
      // A new backend means a new history; its indices must not inherit old marks.
      this.deletedHistoryKeys.clear();
      console.log('[ImageStore] Clearing image cache');
    },
  },
});
