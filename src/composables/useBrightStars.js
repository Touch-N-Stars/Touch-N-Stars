// The named bright stars above the horizon right now, highest first: something to point the mount
// at for a first look, a sync or the finder scope. The catalogue is loaded when it is asked for.
import { ref } from 'vue';
import Papa from 'papaparse';
import { apiStore } from '@/store/store';
import { parseCoordinate } from '@/integrations/celestiaAtlas/coordinateInput.js';
import { equatorialToAltAz } from '@/utils/astronomy';
import { timeSync } from '@/utils/timeSync';

const WIND = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const windDirection = (azDeg) => WIND[Math.round(azDeg / 45) % 8];

let catalogue = null;
async function loadCatalogue() {
  const response = await fetch('/stars.csv');
  if (!response.ok) throw new Error(`stars.csv: ${response.status}`);
  const { data } = Papa.parse(await response.text(), { header: true, skipEmptyLines: true });
  return data
    .map(({ name, magnitude, ra, dec }) => ({
      name,
      magnitude: Number(magnitude),
      raDeg: parseCoordinate(ra, 'ra'),
      decDeg: parseCoordinate(dec, 'dec'),
    }))
    .filter(({ raDeg, decDeg }) => raDeg !== null && decDeg !== null);
}

export function useBrightStars() {
  const store = apiStore();
  const stars = ref([]);
  const failed = ref(false);

  async function refresh() {
    failed.value = false;
    try {
      catalogue ??= await loadCatalogue();
    } catch (error) {
      console.warn('Loading the bright stars failed:', error);
      failed.value = true;
      return;
    }
    const site = store.profileInfo?.AstrometrySettings;
    const now = new Date(timeSync.getServerTime());
    stars.value = catalogue
      .map((star) => ({
        ...star,
        ...equatorialToAltAz(
          star.raDeg,
          star.decDeg,
          now,
          Number(site?.Latitude),
          Number(site?.Longitude)
        ),
      }))
      .filter(({ altDeg }) => altDeg > 0)
      .sort((a, b) => b.altDeg - a.altDeg);
  }

  return { stars, failed, refresh };
}
