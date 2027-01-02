// What the settings page of the built-in guider shows of a setting: its value as text, whether it
// was changed, the axis it belongs to, the summary of a group and the search over all of them.
import {
  defaultSentinel,
  groupSettings,
  settingApplies,
  settingDescription,
  settingFormValue,
  settingLabel,
  settingOptionLabel,
} from '@/utils/nativeGuider';
import { hasQuery, matchesQuery } from '@/utils/textSearch';

const TEXTS = 'components.guider.native.settings';

const typeOf = (setting) => String(setting?.type || 'string').toLowerCase();
const toNumber = (value) => Number(String(value ?? '').replace(',', '.'));

/** Whether the saved value differs from the default. */
export function settingChanged(setting) {
  const def = setting?.defaultValue;
  if (def === null || def === undefined || def === '') return false;
  const type = typeOf(setting);
  if (type === 'action') return false;
  if (type === 'bool') return String(def).toLowerCase() !== String(setting.value).toLowerCase();
  if (type === 'int' || type === 'double') {
    const a = toNumber(def);
    const b = toNumber(setting.value);
    if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) > 1e-9;
  }
  return String(def) !== String(setting.value ?? '');
}

// Settings for which the guider reads 0 as "find it out yourself"
const AUTOMATIC_AT_ZERO = new Set([
  'RaMinMove',
  'DecMinMove',
  'CalibrationStepMs',
  'SaturationAdu',
  'WormTeeth',
  'WormPeriodSeconds',
]);

/** The saved value as text; `effective` is what a "default" stands for at the moment. */
export function settingValueText(i18n, setting, effective = null) {
  const { t } = i18n;
  const type = typeOf(setting);
  if (type === 'action') return '';
  if (type === 'bool') return t(`${TEXTS}.${settingFormValue(setting) ? 'on' : 'off'}`);
  if (type === 'enum') return settingOptionLabel(i18n, setting.name, setting.value ?? '');
  const value = setting.value ?? '';
  const unit = setting.unit ? ` ${setting.unit}` : '';
  if (type === 'int' || type === 'double') {
    const sentinel = defaultSentinel(setting);
    if (sentinel !== null && toNumber(value) === sentinel) {
      const standard = t(`${TEXTS}.defaultValue`);
      return effective === null ? standard : `${standard} (${effective}${unit})`;
    }
    if (AUTOMATIC_AT_ZERO.has(setting.name) && toNumber(value) === 0) {
      return t(`${TEXTS}.automatic`);
    }
    // "1.0" is just 1
    if (value !== '' && Number.isFinite(toNumber(value))) return `${toNumber(value)}${unit}`;
  }
  return value === '' ? '–' : `${value}${unit}`;
}

// The settings of one axis. Below the heading of the axis the label leaves the axis out.
const AXIS_SETTINGS = {
  RaAlgorithm: ['ra', 'algorithm'],
  RaAggression: ['ra', 'aggression'],
  RaHysteresis: ['ra', 'hysteresis'],
  RaLowpass2Aggressiveness: ['ra', 'lowpass2'],
  RaMinMove: ['ra', 'minMove'],
  RaCorrectionPace: ['ra', 'correctionPace'],
  MaxRaDurationMs: ['ra', 'maxPulse'],
  PeriodicErrorPrediction: ['ra'],
  WormPeriodUnit: ['ra'],
  WormTeeth: ['ra'],
  WormPeriodSeconds: ['ra'],
  ForgetPeriodicError: ['ra'],
  DecAlgorithm: ['dec', 'algorithm'],
  DecGuideMode: ['dec', 'guideMode'],
  DecAggression: ['dec', 'aggression'],
  DecHysteresis: ['dec', 'hysteresis'],
  DecLowpass2Aggressiveness: ['dec', 'lowpass2'],
  DecFastSwitch: ['dec', 'fastSwitch'],
  DecMinMove: ['dec', 'minMove'],
  DecCorrectionPace: ['dec', 'correctionPace'],
  MaxDecDurationMs: ['dec', 'maxPulse'],
  BacklashCompensation: ['dec', 'backlashCompensation'],
  BacklashPulseMs: ['dec', 'backlashPulse'],
  BacklashModel: ['dec', 'backlashModel'],
  BacklashRemeasureAfterSlewDeg: ['dec'],
};

/** Label below the heading of the axis, e.g. "Aggression" instead of "RA aggression". */
export function settingAxisLabel(i18n, setting) {
  const short = AXIS_SETTINGS[setting?.name]?.[1];
  return short ? i18n.t(`${TEXTS}.axisLabels.${short}`) : settingLabel(i18n, setting);
}

/** The settings of a group by axis: RA, Dec, then what concerns both. No heading without an axis. */
export function settingSections(settings) {
  const axisOf = (setting) => AXIS_SETTINGS[setting.name]?.[0] ?? 'both';
  const sections = ['ra', 'dec', 'both']
    .map((axis) => ({ axis, settings: settings.filter((s) => axisOf(s) === axis) }))
    .filter((section) => section.settings.length);
  return sections.some(({ axis }) => axis !== 'both') ? sections : [{ axis: null, settings }];
}

// The values that say most about a group
const SUMMARY_SETTINGS = {
  Camera: ['ExposureSeconds', 'Gain'],
  Stars: ['MultiStar', 'MaxStars'],
  Algorithms: ['RaAlgorithm', 'DecAlgorithm'],
  Calibration: ['CalibrationStepMs', 'ReuseCalibration'],
  Dither: ['DitherMode', 'DitherScale'],
  Safety: ['ReacquireTimeoutSec'],
  Incidents: ['IncidentRecorder'],
};

/** The settings of a group that its line in the overview names, as far as they are shown. */
export function summarySettings({ group, settings }) {
  return (SUMMARY_SETTINGS[group] ?? [])
    .map((name) => settings.find((s) => s.name === name))
    .filter(Boolean);
}

/**
 * The groups with the settings a search finds, advanced ones included. The backend's English label
 * holds the words known from PHD2 ("min move"), so they are found whatever the app calls it.
 */
export function searchSettings(i18n, settings, query) {
  if (!hasQuery(query)) return [];
  const applying = (settings || []).filter((s) => settingApplies(s, settings));
  const byLabel = (s) => matchesQuery(query, [settingLabel(i18n, s), s.label, s.name]);
  const byText = (s) => matchesQuery(query, [settingLabel(i18n, s), settingDescription(i18n, s)]);
  // The explanations name other settings, so they count only when no name fits
  const named = applying.filter(byLabel);
  const found = new Set(named.length ? named : applying.filter(byText));
  return groupSettings(settings, { advanced: true })
    .map(({ group, settings: list }) => ({ group, settings: list.filter((s) => found.has(s)) }))
    .filter(({ settings: list }) => list.length);
}
