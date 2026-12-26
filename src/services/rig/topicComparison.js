// Comparison of the v3 topics with what the polling delivers (developer switch "compare"). Logs
// every difference that lasts, when it is over, and a summary per topic, which shows that there
// was something to compare at all.

// A value that keeps moving never shows the same difference twice. Beyond its tolerance for this
// many samples in a row (30 s of polling) it is not explained by the two moments of reading.
export const MOVING_SAMPLES = 15;
export const SUMMARY_MS = 10 * 60 * 1000;
// Per field and summary; a field that keeps coming and going shows up in the summary only.
export const MAX_REPORTS = 3;
const DEFAULT_TOLERANCE = 1e-6;
const MAX_LOGGED_LENGTH = 200;

const isObject = (value) => typeof value === 'object' && value !== null;

function show(value) {
  const text = JSON.stringify(value) ?? 'nothing';
  return text.length > MAX_LOGGED_LENGTH ? `${text.slice(0, MAX_LOGGED_LENGTH)}...` : text;
}

// A rule for the entries of a list leaves out the index: "ReadonlySwitches.Value".
const ruleNameOf = (field) => field.replace(/\.\d+(?=\.|$)/g, '');

// A driver that has no clock: v3 leaves the time out, the ninaAPI delivers the year 1.
const isNoTime = (value) => value === null || /^0001-/.test(value);

// Without a zone it comes from a driver that does not say that it is UTC.
const secondsOf = (time) => Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(time) ? time : `${time}Z`) / 1000;

/** A number, or one written like -05° 15' 30" or 05:15:30; NaN for anything else. */
function numberOf(value) {
  if (typeof value === 'number') return value;
  const parts = /^\s*(-?)(\d+)\D+(\d+)\D+(\d+(?:[.,]\d+)?)\D*$/.exec(value);
  if (!parts) return NaN;
  const [whole, minutes, seconds] = parts.slice(2).map((part) => Number(part.replace(',', '.')));
  return (parts[1] ? -1 : 1) * (whole + minutes / 60 + seconds / 3600);
}

const isPaused = (ours, theirs, { pauseWhile }) => Boolean(ours[pauseWhile] || theirs[pauseWhile]);

/**
 * Everything the two sides say differently: Map of field ("Coordinates.RA") to { ours, theirs }.
 * A missing field and null are the same: the contract leaves out a field without a value.
 *
 * Rules: `ignore` names fields that are never compared; `leftOut` tells when a field may be missing
 * in v3 although the polling has it; `onlyInV3` names fields the polling does not have everywhere;
 * `times` are written in different ways and may be this many seconds apart; `tolerance` is for values that move, because both sides are read at different
 * moments, `circle` for those of them that start again at 0, and `pauseWhile` names the flag that
 * keeps them from being compared; `movingSamples` replaces MOVING_SAMPLES.
 * @param {{ ignore?: string[], leftOut?: Record<string, (ours: object) => boolean>,
 *   onlyInV3?: string[],
 *   times?: Record<string, number>, tolerance?: Record<string, number>,
 *   circle?: Record<string, number>, pauseWhile?: string, movingSamples?: number }} rules
 * @param {(field: string, deviation: number) => void} [measure] gets every field with a tolerance
 */
export function differences(ours, theirs, rules = {}, measure = () => {}) {
  const {
    ignore = [],
    leftOut = {},
    onlyInV3 = [],
    times = {},
    tolerance = {},
    circle = {},
  } = rules;
  const paused = isPaused(ours, theirs, rules);
  const found = new Map();
  const isSame = (a, b, field, rule) => {
    const isTime = rule in times;
    if (isTime && isNoTime(a) && isNoTime(b)) return true;
    const limit = (isTime ? times : tolerance)[rule];
    if (limit === undefined && [a, b].some((v) => typeof v !== 'number')) return a === b;
    let deviation = isTime ? secondsOf(a) - secondsOf(b) : numberOf(a) - numberOf(b);
    if (Number.isNaN(deviation)) return a === b;
    if (rule in circle) deviation -= circle[rule] * Math.round(deviation / circle[rule]);
    if (limit) measure(field, deviation);
    return Math.abs(deviation) <= (limit ?? DEFAULT_TOLERANCE);
  };
  const walk = (left, right, path) => {
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      const field = path + key;
      const rule = ruleNameOf(field);
      if (ignore.includes(rule) || (paused && rule in tolerance)) continue;
      const [a, b] = [left[key] ?? null, right[key] ?? null];
      if (a === null && leftOut[rule]?.(ours)) continue;
      if (b === null && onlyInV3.includes(rule)) continue;
      const comparable = isObject(a) && isObject(b) && Array.isArray(a) === Array.isArray(b);
      if (comparable && (!Array.isArray(a) || a.length === b.length)) walk(a, b, `${field}.`);
      else if (!isSame(a, b, field, rule)) found.set(field, { ours: a, theirs: b });
    }
  };
  walk(ours, theirs, '');
  return found;
}

const add = (counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1);
const signed = (value) => `${value > 0 ? '+' : ''}${Number(value.toFixed(3))}`;

/** What happened to one topic since the last summary. */
class Summary {
  compared = 0;
  paused = 0;
  disconnected = 0;
  skipped = new Map(); // reason -> samples
  differing = new Map(); // field -> samples
  reports = new Map(); // field -> logged differences
  deviations = new Map(); // field with a tolerance -> { count, sum, largest }

  measure(field, deviation) {
    const { count, sum, largest } = this.deviations.get(field) ?? { count: 0, sum: 0, largest: 0 };
    this.deviations.set(field, {
      count: count + 1,
      sum: sum + deviation,
      largest: Math.abs(deviation) > Math.abs(largest) ? deviation : largest,
    });
  }

  toString() {
    const list = (counts) => [...counts].map(([name, count]) => `${name} ${count}x`).join(', ');
    const deviations = [...this.deviations]
      .map(([field, { count, sum, largest }]) => [field, signed(sum / count), signed(largest)])
      .filter(([, , largest]) => largest !== '0')
      .map(([field, mean, largest]) => `${field} mean ${mean} largest ${largest}`);
    return [
      `${this.compared} compared`,
      this.paused && `position not compared while slewing ${this.paused}x`,
      this.disconnected && `${this.disconnected} with the device disconnected`,
      `skipped: ${list(this.skipped) || 'none'}`,
      `different: ${list(this.differing) || 'none'}`,
      deviations.length && `v3 minus polling: ${deviations.join(', ')}`,
    ]
      .filter(Boolean)
      .join('; ');
  }
}

export class TopicComparison {
  // topic -> field -> { key, samples, reported }: the differences of the last sample
  #running = new Map();
  // topic -> Summary
  #summaries = new Map();
  #summarySince = null;
  // Topics whose ignored fields have been named in this run
  #announced = new Set();

  #summaryOf(topic) {
    this.#summarySince ??= Date.now();
    if (!this.#summaries.has(topic)) this.#summaries.set(topic, new Summary());
    return this.#summaries.get(topic);
  }

  #runningOf(topic) {
    if (!this.#running.has(topic)) this.#running.set(topic, new Map());
    return this.#running.get(topic);
  }

  sample(topic, ours, theirs, rules = {}) {
    const summary = this.#summaryOf(topic);
    summary.compared += 1;
    const paused = isPaused(ours, theirs, rules);
    if (paused) summary.paused += 1;
    this.#announce(topic, rules);
    const measure = (field, deviation) => summary.measure(field, deviation);
    this.#follow(
      topic,
      differences(ours, theirs, rules, measure),
      rules,
      (field) => !paused || !(ruleNameOf(field) in rules.tolerance)
    );
  }

  #announce(topic, { ignore }) {
    if (!ignore || this.#announced.has(topic)) return;
    this.#announced.add(topic);
    console.log(`[Rig compare] ${topic}: never compared: ${ignore.join(', ')}`);
  }

  /** The polling does not ask for a device that counts as disconnected: only that is compared. */
  sampleDisconnected(topic, ours) {
    this.#summaryOf(topic).disconnected += 1;
    const [known, polled] = [{ Connected: ours.Connected }, { Connected: false }];
    this.#follow(topic, differences(known, polled), {}, (field) => field === 'Connected');
  }

  /** One side has no value: the next sample does not follow the last one. */
  skip(topic, reason) {
    add(this.#summaryOf(topic).skipped, reason);
    this.#follow(topic, new Map(), {}, () => false);
  }

  #follow(topic, found, { movingSamples = MOVING_SAMPLES }, wasCompared = () => true) {
    const { differing, reports } = this.#summaryOf(topic);
    const running = this.#runningOf(topic);
    for (const [field, { samples, reported }] of running) {
      if (found.has(field)) continue;
      const isOver = wasCompared(field);
      if (reported && isOver) {
        console.warn(`[Rig compare] ${topic}.${field}: same again after ${samples} samples`);
      }
      // A logged difference stays open until a comparison says that it is over.
      if (!reported || isOver) running.delete(field);
    }
    for (const [field, { ours, theirs }] of found) {
      add(differing, field);
      const before = running.get(field);
      const key = JSON.stringify([ours, theirs]);
      const samples = (before?.samples ?? 0) + 1;
      const lasts = before?.key === key || samples >= movingSamples;
      let reported = before?.reported ?? false;
      if (lasts && !reported && (reports.get(field) ?? 0) < MAX_REPORTS) {
        reported = true;
        add(reports, field);
        console.warn(`[Rig compare] ${topic}.${field}: v3 ${show(ours)}, polling ${show(theirs)}`);
      }
      running.set(field, { key, samples, reported });
    }
  }

  /** Called with every sample; logs one line per topic when the time has come. */
  summarizeIfDue() {
    if (this.#summarySince !== null && Date.now() - this.#summarySince >= SUMMARY_MS) {
      this.#summarize();
    }
  }

  /** The end of a run: logs what was counted and forgets everything. */
  finish() {
    this.#summarize();
    this.#running.clear();
    this.#announced.clear();
  }

  #summarize() {
    for (const [topic, summary] of this.#summaries) {
      console.log(`[Rig compare] ${topic} summary: ${summary}`);
    }
    this.#summaries.clear();
    this.#summarySince = null;
  }
}
