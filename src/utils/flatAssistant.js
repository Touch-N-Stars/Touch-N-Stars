// The decisions behind the flat assistant page. No Vue, no stores.
// A setup is what the user chose there (settings store, `flats.setup`):
// { light, adjust, keepClosed, filterIds, configs }
import { FLATS_GENERAL, flatFilterConfig } from '@/utils/simpleFlats';

/** What lights the telescope. */
export const FLAT_LIGHTS = ['panel', 'tablet', 'sky'];

/** Key of the values of a run without a filter wheel, next to the filter ids. */
export const flatConfigKey = (filterId) => String(filterId ?? FLATS_GENERAL);

/**
 * The setup kept by versions with one form for a single filter and one for several.
 * light null = not chosen yet, filterIds null = the filter in the light path.
 */
export function setupFromOldSettings(flats) {
  const multi = flats?.activeMode === 'multi' ? (flats.multiMode ?? {}) : null;
  const mode = multi ? multi.selectedMode : flats?.selectedOption;
  const { brightness, exposureTime, minBrightness, maxBrightness } = flats ?? {};
  return {
    light: { AutoBrightness: 'panel', SkyFlat: 'sky' }[mode] ?? null,
    adjust: mode === 'AutoBrightness' ? 'brightness' : 'exposure',
    keepClosed: Boolean(multi ? multi.keepClosed : flats?.keepClosed),
    filterIds: multi?.activeFilterIds?.length ? [...multi.activeFilterIds] : null,
    configs: {
      ...(multi?.filterConfigs ?? {}),
      [FLATS_GENERAL]: Object.fromEntries(
        Object.entries({ brightness, exposureTime, minBrightness, maxBrightness }).filter(
          ([, value]) => Number.isFinite(value)
        )
      ),
    },
  };
}

/** N.I.N.A.'s name for what the user chose. */
export function flatMode({ light, adjust }) {
  if (light === 'sky') return 'SkyFlat';
  return light === 'panel' && adjust === 'brightness' ? 'AutoBrightness' : 'AutoExposure';
}

/**
 * The values of one filter, or of a run without a filter wheel (filterId null). `own` are the ones
 * the profile has no place for, or that were changed a moment ago.
 */
export function flatConfig(profileInfo, filterId, own = {}) {
  const number = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
  const count = number(profileInfo?.FlatWizardSettings?.FlatCount, 20);
  const base = flatFilterConfig(profileInfo, filterId, count);
  if (filterId === null || filterId === undefined) {
    const camera = profileInfo?.CameraSettings;
    base.gain = camera?.Gain ?? base.gain;
    base.offset = camera?.Offset ?? base.offset;
    base.minExposure = number(camera?.MinFlatExposureTime, base.minExposure);
    base.maxExposure = number(camera?.MaxFlatExposureTime, base.maxExposure);
  }
  const known = Object.entries(own ?? {}).filter(
    ([, value]) => value !== null && value !== undefined
  );
  return { ...base, ...Object.fromEntries(known) };
}

const FILTER_PATHS = {
  gain: 'Gain',
  offset: 'Offset',
  minExposure: 'MinFlatExposureTime',
  maxExposure: 'MaxFlatExposureTime',
  histogramMean: 'HistogramMeanTarget',
  meanTolerance: 'HistogramTolerance',
  minBrightness: 'MinAbsoluteFlatDeviceBrightness',
  maxBrightness: 'MaxAbsoluteFlatDeviceBrightness',
};
const GENERAL_PATHS = {
  count: 'FlatWizardSettings-FlatCount',
  minExposure: 'CameraSettings-MinFlatExposureTime',
  maxExposure: 'CameraSettings-MaxFlatExposureTime',
  histogramMean: 'FlatWizardSettings-HistogramMeanTarget',
  meanTolerance: 'FlatWizardSettings-HistogramTolerance',
};

/** Where the profile keeps a value, as { path, value }, or null when it has no place for it. */
export function flatProfileWrite(profileInfo, filterId, field, value) {
  const general = filterId === null || filterId === undefined;
  const name = general ? GENERAL_PATHS[field] : FILTER_PATHS[field];
  if (!name) return null;
  let next = value;
  if (field === 'histogramMean' || field === 'meanTolerance') next = value / 100;
  // -1 follows the camera, so a filter does not freeze the value the camera has today
  if (field === 'gain' && value === (profileInfo?.CameraSettings?.Gain ?? 0)) next = -1;
  if (field === 'offset' && value === (profileInfo?.CameraSettings?.Offset ?? 0)) next = -1;
  const path = general
    ? name
    : `FilterWheelSettings-FilterWheelFilters-${filterId}-FlatWizardFilterSettings-${name}`;
  return { path, value: String(next) };
}

/** The fields a filter shows, by what is looked for. */
export function flatFields(mode, panelConnected) {
  const search = {
    AutoBrightness: ['exposureTime', 'minBrightness', 'maxBrightness'],
    AutoExposure: ['minExposure', 'maxExposure', ...(panelConnected ? ['brightness'] : [])],
    SkyFlat: ['minExposure', 'maxExposure'],
  }[mode];
  return ['count', ...search, 'histogramMean', 'meanTolerance', 'gain', 'offset', 'binning'];
}

/**
 * The levels N.I.N.A. accepts, as fractions of the full scale. The tolerance is a part of the
 * target, not of the full scale: 50 % with 10 % tolerance reaches from 45 to 55 %.
 */
export function flatLevelBounds(meanPercent, tolerancePercent) {
  const mean = meanPercent / 100;
  const margin = mean * (tolerancePercent / 100);
  return { mean, low: Math.max(0, mean - margin), high: Math.min(1, mean + margin) };
}

/** 'dim', 'bright' or 'ok' for a measured level, null without one. */
export function flatLevel(adu, maxADU, { histogramMean, meanTolerance }) {
  if (adu === null || adu === undefined || !(maxADU > 0)) return null;
  const { low, high } = flatLevelBounds(histogramMean, meanTolerance);
  const level = adu / maxADU;
  if (level < low) return 'dim';
  return level > high ? 'bright' : 'ok';
}

const ROW_STATES = ['pending', 'running', 'success', 'dim', 'bright', 'stopped'];

/**
 * One row per filter of the current or last run. The plugin reports them; a run the app drives
 * itself (`own`: { filters, results, currentId }) is put together from what the store knows.
 */
export function flatRunRows(status, own) {
  if (status?.Filters?.length) {
    return status.Filters.map((filter, index) => ({
      key: String(filter.FilterId ?? `none-${index}`),
      filterId: filter.FilterId ?? null,
      name: filter.FilterName ?? '',
      state: ROW_STATES.includes(filter.State) ? filter.State : 'failed',
      done: Math.max(0, Number(filter.Completed) || 0),
      total: Number(filter.Count) || 0,
      error: filter.Error || '',
    }));
  }
  return (own?.filters ?? []).map(({ filterId, name, count }) => {
    const result = own.results?.[flatConfigKey(filterId)];
    const current = !result && filterId === own.currentId;
    return {
      key: flatConfigKey(filterId),
      filterId,
      name: name ?? '',
      state: result ?? (current ? 'running' : 'pending'),
      done:
        result === 'success'
          ? count
          : current
            ? Math.max(0, Number(status?.CompletedIterations) || 0)
            : 0,
      total: count,
      error: '',
    };
  });
}

/** The filters of a finished run that did not get their flats. */
export const unfinishedFilterIds = (rows) =>
  rows.filter((row) => row.state !== 'success').map((row) => row.filterId);
