// The problems of a running sequence and the verdict drawn from them, shared by the simple mode's
// cockpit and the overview page, so both call the same thing a problem.
import { computed, toValue } from 'vue';
import { useI18n } from 'vue-i18n';
import { fmt } from '@/composables/useImagingQuality';
import { imagingVerdict, STARLESS_ALERT_FRAMES } from '@/utils/simpleMode';

/** Color of the dot next to a verdict. */
export const VERDICT_DOT = {
  good: 'bg-status-ok',
  warn: 'bg-status-warn',
  danger: 'bg-status-danger',
  waiting: 'bg-content-faint',
};

/**
 * @param {ReturnType<typeof import('./useImagingQuality').useImagingQuality>} quality
 * @param {object} state
 * @param {import('vue').MaybeRefOrGetter<number>} state.lostDevices devices that are not connected
 * @param {import('vue').MaybeRefOrGetter<string>} state.notGuidingText set while guiding should
 *   run and does not
 * @param {import('vue').MaybeRefOrGetter<string>} [state.unsafeText] set while the safety monitor
 *   reports unsafe
 */
export function useImagingAlerts(quality, { lostDevices, notGuidingText, unsafeText = '' }) {
  const { t } = useI18n();
  const A = 'components.simpleMode.cockpit.alerts';

  const alerts = computed(() => {
    const list = [];
    const add = (key, level, text, to = null) => list.push({ key, level, text, to });

    if (toValue(unsafeText)) add('unsafe', 'danger', toValue(unsafeText));
    if (toValue(lostDevices) > 0) {
      add('devices', 'danger', t(`${A}.devices`, { count: toValue(lostDevices) }), '/equipment');
    }
    if (['LostLock', 'Reacquiring'].includes(quality.guiderState.value)) {
      add('lost', 'danger', t(`${A}.starLost`), '/guider');
    } else if (toValue(notGuidingText)) {
      add('guiding', 'warn', toValue(notGuidingText), '/guider');
    }
    if (quality.guidingRating.value.level === 'poor') {
      const values = {
        rms: fmt(quality.guideRms.value?.total),
        scale: fmt(quality.imageScale.value),
      };
      add('rms', 'warn', t(`${A}.guidingPoor`, values), '/guider');
    }
    if (quality.starless.value >= STARLESS_ALERT_FRAMES) {
      const count = quality.starless.value;
      add('starless', 'warn', t(`${A}.starless`, { count }), '/overview?tab=images');
    }
    if (quality.hfr.value?.level === 'poor') {
      const change = Math.round(quality.hfr.value.change * 100);
      add('hfr', 'warn', t(`${A}.hfrRising`, { change }), '/autofocus');
    }
    if (quality.coolingQuality.value.level === 'poor') {
      const values = {
        temp: fmt(quality.sensorTemp.value, 1),
        target: quality.coolingTarget.value,
      };
      add('cooling', 'warn', t(`${A}.cooling`, values), '/camera');
    }
    return list;
  });

  const verdict = computed(() =>
    imagingVerdict({
      alerts: alerts.value,
      levels: [
        quality.guidingQuality.value.level,
        quality.focusQuality.value.level,
        quality.coolingQuality.value.level,
      ],
    })
  );

  return { alerts, verdict };
}
