// The guiding RMS in N.I.N.A.'s shape ({ RA, Dec, Total } with Pixel and Arcseconds) for every place
// outside the guider page. N.I.N.A. counts from the start of guiding, the built-in guider's page
// shows its last frames: with that guider the page's value is taken, so the app shows one number.
import { computed } from 'vue';
import { apiStore } from '@/store/store';
import { useNativeGuiderStore } from '@/store/nativeGuiderStore';
import { isNativeGuiderInUse, nativeGuideRms } from '@/utils/nativeGuider';

// Fewer frames say nothing yet.
const MIN_FRAMES = 5;

export function useGuiderRms() {
  const store = apiStore();
  const nativeGuiderStore = useNativeGuiderStore();

  return computed(() => {
    // Without its socket the built-in guider's frames stand still and would pass for current ones.
    if (isNativeGuiderInUse(store) && nativeGuiderStore.wsConnected) {
      const rms = nativeGuideRms(nativeGuiderStore.windowStats, nativeGuiderStore.steps);
      if (rms.total !== null && rms.count >= MIN_FRAMES) {
        return {
          RA: { Pixel: rms.raPx, Arcseconds: rms.ra },
          Dec: { Pixel: rms.decPx, Arcseconds: rms.dec },
          Total: { Pixel: rms.totalPx, Arcseconds: rms.total },
        };
      }
    }
    return store.guiderInfo?.RMSError ?? null;
  });
}
