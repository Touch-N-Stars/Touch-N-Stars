// The RA/Dec and Alt/Az fields of the mount page. What is typed there becomes the position of the
// framing store only once both values of a pair are complete and valid, and it is a position of its
// own: the object chosen before is dropped, so nothing goes on using its name for another place.
// Moving the frame of a target (SkyAtlas, framing assistant) does not come through here.
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { useToastStore } from '@/store/toastStore';
import {
  altAzToRaDec,
  degreesToDMS,
  degreesToHMS,
  dmsToDegrees,
  hmsToDegrees,
  parseAngleInput,
  raDecToAltAz,
} from '@/utils/utils';

const RA_PATTERN = /^([01]?[0-9]|2[0-3]):([0-5]?[0-9]):(60(\.0+)?|[0-5]?[0-9](\.\d+)?)$/;
const DEC_PATTERN =
  /^(\+|-)?(90:00:00(\.0+)?|([0-8]?[0-9]):([0-5]?[0-9]):(60(\.0+)?|[0-5][0-9](\.\d+)?))$/;

// Each returns degrees, or null for anything incomplete or out of range.
const PARSERS = {
  ra: (text) => (RA_PATTERN.test(text) ? hmsToDegrees(text) % 360 : null),
  dec: (text) => (DEC_PATTERN.test(text) ? dmsToDegrees(text) : null),
  alt: (text) => inRange(parseAngleInput(text), (value) => Math.abs(value) <= 90),
  az: (text) => inRange(parseAngleInput(text), (value) => value >= 0 && value < 360),
};
const INVALID = {
  ra: 'components.slewAndCenter.errors.invalidRAInput',
  dec: 'components.slewAndCenter.errors.invalidDECInput',
  alt: 'components.slewAndCenter.errors.invalidAltInput',
  az: 'components.slewAndCenter.errors.invalidAzInput',
};

function inRange(value, check) {
  return value !== null && check(value) ? value : null;
}

export function useManualCoordinates() {
  const store = apiStore();
  const framingStore = useFramingStore();
  const toastStore = useToastStore();
  const { t } = useI18n();

  const fields = { ra: ref(''), dec: ref(''), alt: ref(''), az: ref('') };
  // What the app itself wrote into each field and the exact value behind it. Leaving a field
  // that still says the same is no input.
  const shown = {};
  // The pair the position was given in, for the highlight
  const source = ref(null);
  const isEditingAltAz = ref(false);
  let altAzPosition = null;

  function show(field, text, value) {
    fields[field].value = text;
    shown[field] = { text, value };
  }

  function empty(...names) {
    names.forEach((field) => show(field, '', null));
  }

  // The value of a field in degrees: exact while it was not touched, null when unusable.
  function read(field) {
    const text = String(fields[field].value ?? '').trim();
    if (text === shown[field].text) return shown[field].value;
    const value = PARSERS[field](text);
    // Only written differently, like 00:42:44 instead of 0:42:44.0
    return value !== null && value === PARSERS[field](shown[field].text)
      ? shown[field].value
      : value;
  }

  function isChanged(field) {
    if (String(fields[field].value ?? '').trim() === shown[field].text) return false;
    const value = read(field);
    return value === null || value !== shown[field].value;
  }

  function showPosition() {
    if (!framingStore.hasPosition) return;
    const { RAangle, DECangle, RAangleString, DECangleString } = framingStore;
    show('ra', RAangleString || degreesToHMS(RAangle), RAangle);
    show('dec', DECangleString || degreesToDMS(DECangle), DECangle);
    source.value =
      altAzPosition?.ra === RAangle && altAzPosition.dec === DECangle ? 'altAz' : 'raDec';
    showAltAz();
  }

  // Changes with the time, so it is called regularly too.
  function showAltAz() {
    const site = store.profileInfo?.AstrometrySettings;
    if (isEditingAltAz.value || !framingStore.hasPosition || !site) return;
    const { altitude, azimuth } = raDecToAltAz(
      framingStore.RAangle,
      framingStore.DECangle,
      site.Latitude,
      site.Longitude
    );
    show('alt', altitude.toFixed(3), altitude);
    show('az', azimuth.toFixed(3), azimuth);
  }

  // Reports an input that cannot be read. An empty field is just not filled in yet.
  function reportInvalid(field) {
    if (!String(fields[field].value ?? '').trim() || read(field) !== null) return;
    toastStore.showToast({
      type: 'error',
      title: t('components.slewAndCenter.errors.invalidInputTitle'),
      message: t(INVALID[field]),
    });
  }

  function dropPosition(...otherPair) {
    framingStore.clearTarget();
    empty(...otherPair);
    source.value = null;
  }

  function commitRaDec(field) {
    if (!isChanged(field)) return;
    reportInvalid(field);
    const ra = read('ra');
    const dec = read('dec');
    if (ra === null || dec === null) return dropPosition('alt', 'az');
    framingStore.setManualPosition(ra, dec);
    showPosition();
  }

  function commitAltAz(field) {
    if (!isChanged(field)) return;
    reportInvalid(field);
    const alt = read('alt');
    const az = read('az');
    const site = store.profileInfo?.AstrometrySettings;
    if (alt === null || az === null || !site) return dropPosition('ra', 'dec');
    const { ra, dec } = altAzToRaDec(alt, az, site.Latitude, site.Longitude);
    altAzPosition = { ra: ((ra % 360) + 360) % 360, dec };
    framingStore.setManualPosition(altAzPosition.ra, dec);
    show('alt', fields.alt.value.trim(), alt);
    show('az', fields.az.value.trim(), az);
    showPosition();
  }

  empty('ra', 'dec', 'alt', 'az');
  showPosition();
  // Every target chosen elsewhere and every move of its frame shows up in the fields. Without a
  // position they keep what is typed, it may still become one.
  watch(
    () => [
      framingStore.RAangle,
      framingStore.DECangle,
      framingStore.RAangleString,
      framingStore.DECangleString,
    ],
    showPosition
  );

  return { fields, source, isEditingAltAz, commitRaDec, commitAltAz, showAltAz };
}
