// The status lines of the built-in guider are English and fixed (read from NINA.GuideEngine and
// InternalGuider.cs of PINS). Each known one gets a translation, anything else stays as it is.
const BASE = 'components.guider.native';
const NUMBER = '([\\d.,]+)';
const DIRECTION = '(North|South|East|West)';

const direction = (t, name) => t(`${BASE}.calibration.directions.${name}`);
const line = (pattern, text) => [new RegExp(`^${pattern}$`), text];

const LINES = [
  line('Settling', (t) => t(`${BASE}.strip.settling`)),
  line(`Settling: ${NUMBER} px, ${NUMBER}/${NUMBER} s`, (t, [distance, time, settleTime]) =>
    t(`${BASE}.progress.settling`, { distance, time, settleTime })
  ),
  line('Settled', (t) => t(`${BASE}.progress.settled`)),
  line('Calibrating', (t) => t(`${BASE}.states.Calibrating`)),
  line('Calibrating: (.+)', (t, [step]) =>
    t(`${BASE}.progress.calibrating`, { step: guiderStatusText(t, step) })
  ),
  line('Starting calibration', (t) => t(`${BASE}.progress.starting`)),
  line('Calibration complete', (t) => t(`${BASE}.progress.complete`)),
  line(`${DIRECTION} step +(\\d+), dist= *${NUMBER}`, (t, [name, step, distance]) =>
    t(`${BASE}.progress.stepDistance`, { direction: direction(t, name), step, distance })
  ),
  line(`(?:Nudge )?${DIRECTION}(?: step)? +(\\d+)`, (t, [name, step]) =>
    t(`${BASE}.progress.step`, { direction: direction(t, name), step })
  ),
  line('Clearing backlash step +(\\d+)', (t, [step]) => t(`${BASE}.progress.clearing`, { step })),
  line(`Dec play: ${DIRECTION} (\\d+) ms`, (t, [name, ms]) =>
    t(`${BASE}.progress.play`, { direction: direction(t, name), ms })
  ),
  line('Dec play measured', (t) => t(`${BASE}.progress.playMeasured`)),
  line('Dec play not measured: (.+)', (t, [reason]) =>
    t(`${BASE}.progress.playNotMeasured`, { reason })
  ),
];

/** A status line of the built-in guider in the language of the app. */
export function guiderStatusText(t, status) {
  const text = String(status ?? '').trim();
  for (const [pattern, translate] of LINES) {
    const match = pattern.exec(text);
    if (match) return translate(t, match.slice(1));
  }
  return text;
}
