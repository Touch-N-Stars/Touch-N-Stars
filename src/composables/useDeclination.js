import { computed, ref } from 'vue';
import { fromDecParts, signedDecDegrees } from '@/utils/declination';

/**
 * The declination of a sequence item as the three fields degrees, minutes and seconds.
 *
 * The sign belongs to the whole angle, but the user types it with the degrees. Between 0 and -1
 * degrees these are -0, so the field for them needs `signedZero` (NumberInputPicker).
 *
 * @param {() => object} getCoords NINA's input coordinates (NegativeDec, DecDegrees, ...)
 * @param {(degrees: number, parts: object) => void} save gets the angle and its parts
 */
export function useDeclination(getCoords, save) {
  // At exactly 0 the backend knows no sign. It is kept until minutes or seconds are typed.
  const zeroIsNegative = ref(false);

  const decDeg = computed(() => {
    const { DecDegrees, DecMinutes, DecSeconds } = getCoords();
    const isZero = !DecDegrees && !DecMinutes && !DecSeconds;
    return isZero && zeroIsNegative.value ? -0 : signedDecDegrees(getCoords());
  });

  function saveDec(degrees, minutes, seconds) {
    zeroIsNegative.value = Object.is(Number(degrees), -0);
    save(...fromDecParts(degrees, minutes, seconds));
  }

  const minutes = () => getCoords().DecMinutes ?? 0;
  const seconds = () => getCoords().DecSeconds ?? 0;

  return {
    decDeg,
    saveDecDegrees: (value) => saveDec(value, minutes(), seconds()),
    saveDecMinutes: (value) => saveDec(decDeg.value, value, seconds()),
    saveDecSeconds: (value) => saveDec(decDeg.value, minutes(), value),
  };
}
