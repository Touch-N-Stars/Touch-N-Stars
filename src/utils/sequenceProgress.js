// Where a running sequence stands and when it ends, for sequences of any shape: nested containers,
// loops in loops, loops with a time limit. Pure functions over the /sequence/current tree.
//
// The end is only told when the tree proves it. A loop that runs while a target is high enough or
// the sky is safe, a wait for an event, or an instruction of a plugin has no duration to add up;
// then there is no end time instead of a wrong one.

import { isParallelContainer } from '@/utils/sequenceFlow';
import {
  FRAME_OVERHEAD_SECONDS,
  LOOP_CONDITION_TYPE,
  MERIDIAN_FLIP_TRIGGER_TYPE,
  SMART_EXPOSURE_TYPE,
  START_GUIDING_TYPE,
  TAKE_MANY_EXPOSURES_TYPE,
  exposureRow,
  formatClock,
  itemDisplayName,
} from '@/utils/sequenceSimple';

const SEQ = 'NINA.Sequencer';
const TARGET_AREA_TYPE = `${SEQ}.Container.TargetAreaContainer`;
const TIME_CONDITION_TYPE = `${SEQ}.Conditions.TimeCondition`;
const TIME_SPAN_CONDITION_TYPE = `${SEQ}.Conditions.TimeSpanCondition`;
const STOP_GUIDING_TYPE = `${SEQ}.SequenceItem.Guider.StopGuiding`;
const WAIT_FOR_TIME_SPAN_TYPE = `${SEQ}.SequenceItem.Utility.WaitForTimeSpan`;

// Containers that just run their items. A plugin's container (Target Scheduler) decides itself.
const PLAIN_CONTAINERS = new Set([
  `${SEQ}.Container.StartAreaContainer`,
  TARGET_AREA_TYPE,
  `${SEQ}.Container.EndAreaContainer`,
  `${SEQ}.Container.SequentialContainer`,
  `${SEQ}.Container.ParallelContainer`,
  `${SEQ}.Container.DeepSkyObjectContainer`,
  SMART_EXPOSURE_TYPE,
  TAKE_MANY_EXPOSURES_TYPE,
]);
const EXPOSURE_TYPES = new Set([
  `${SEQ}.SequenceItem.Imaging.TakeExposure`,
  `${SEQ}.SequenceItem.Imaging.TakeSubframeExposure`,
]);
// The ramp of the camera takes its minutes.
const RAMP_TYPES = new Set([
  `${SEQ}.SequenceItem.Camera.CoolCamera`,
  `${SEQ}.SequenceItem.Camera.WarmCamera`,
]);
// Short steps the estimate leaves out, as the simple view does: slews, centering, focusing, ...
const SHORT_STEPS =
  /^NINA\.Sequencer\.SequenceItem\.((Autofocus|Camera|Connect|Dome|Expressions|FilterWheel|Focuser|Guider|Platesolving|Rotator|Switch|Telescope)\.\w+|FlatDevice\.(OpenCover|CloseCover|ToggleLight|SetBrightness)|Utility\.(Annotation|SaveSequence|LoadImagingLayout))$/;

const DONE_STATUSES = new Set(['FINISHED', 'SKIPPED', 'FAILED']);

function finite(value) {
  const n = value === null || value === '' ? NaN : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Seconds of the plugin's "hh:mm:ss", or null. */
function spanSeconds(text) {
  const match = /^(\d+):(\d\d):(\d\d)/.exec(String(text ?? ''));
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

const typeOf = (item) =>
  String(item?.FullTypeName ?? '')
    .split(',')[0]
    .trim();
const isOff = (item) => item?.Status === 'DISABLED';

// Durations are { seconds, atMost }, or null when they cannot be told. atMost: it may end earlier.
const NOTHING = { seconds: 0, atMost: false };

/**
 * How long an item takes. fresh: from its beginning, whatever its state is (a further pass of a
 * loop); otherwise what is left of it. startS: when it starts, in seconds from now; null when that
 * is not known, which leaves a clock time without a meaning.
 */
function duration(item, startS, fresh) {
  if (isOff(item) || (!fresh && DONE_STATUSES.has(item?.Status))) return NOTHING;
  const type = typeOf(item);
  if (EXPOSURE_TYPES.has(type)) {
    const seconds = finite(item.ExposureTime);
    return seconds === null ? null : { seconds: seconds + FRAME_OVERHEAD_SECONDS, atMost: false };
  }
  if (PLAIN_CONTAINERS.has(type)) return containerDuration(item, startS, fresh);
  if (RAMP_TYPES.has(type)) {
    return { seconds: Math.max(finite(item.Duration) ?? 0, 0) * 60, atMost: false };
  }
  if (type === WAIT_FOR_TIME_SPAN_TYPE) {
    const seconds = finite(item.Time);
    return seconds === null ? null : { seconds, atMost: false };
  }
  return SHORT_STEPS.test(type) ? NOTHING : null;
}

/** One pass through the items of a container. */
function passDuration(container, startS, fresh) {
  const parallel = isParallelContainer(container);
  let seconds = 0;
  let atMost = false;
  for (const item of container.Items ?? []) {
    const part = duration(item, startS === null ? null : startS + (parallel ? 0 : seconds), fresh);
    if (!part) return null;
    seconds = parallel ? Math.max(seconds, part.seconds) : seconds + part.seconds;
    atMost ||= part.atMost;
  }
  return { seconds, atMost };
}

function containerDuration(container, startS, fresh) {
  // Without a condition a container runs once; with several the first one that is through ends it.
  let passes = Infinity;
  let limit = Infinity;
  let open = false;
  const conditions = (container.Conditions ?? []).filter((condition) => !isOff(condition));
  if (conditions.length === 0) passes = 1;
  for (const condition of conditions) {
    const type = typeOf(condition);
    if (type === LOOP_CONDITION_TYPE) {
      const iterations = finite(condition.Iterations) ?? 0;
      const completed = fresh ? 0 : (finite(condition.CompletedIterations) ?? 0);
      passes = Math.min(passes, Math.max(iterations - completed, 0));
    } else if (type === TIME_CONDITION_TYPE && startS !== null) {
      const left = spanSeconds(condition.RemainingTime);
      if (left === null) open = true;
      else limit = Math.min(limit, Math.max(left - startS, 0));
    } else if (type === TIME_SPAN_CONDITION_TYPE) {
      const whole =
        (finite(condition.Hours) ?? 0) * 3600 +
        (finite(condition.Minutes) ?? 0) * 60 +
        (finite(condition.Seconds) ?? 0);
      limit = Math.min(limit, fresh ? whole : (spanSeconds(condition.RemainingTime) ?? whole));
    } else {
      // Altitude, safety, moon, ...: may end the loop at any time
      open = true;
    }
  }
  if (passes === 0) return NOTHING;

  let work = null;
  if (Number.isFinite(passes)) {
    const first = passDuration(container, startS, fresh);
    const further = passes > 1 ? passDuration(container, null, true) : NOTHING;
    if (first && further) {
      work = {
        seconds: first.seconds + (passes - 1) * further.seconds,
        atMost: open || first.atMost || further.atMost,
      };
    }
  }
  if (Number.isFinite(limit) && (!work || work.seconds > limit)) {
    return { seconds: limit, atMost: true };
  }
  return work;
}

/**
 * What is left of the whole sequence, or null when it cannot be told.
 * @param {object[]} tree the store's tree: the global triggers, then the areas
 * @returns {{ seconds: number, atMost: boolean } | null} atMost: a limit, it may end earlier
 */
export function sequenceTimeLeft(tree) {
  const areas = (tree ?? []).slice(1);
  return areas.length ? passDuration({ Items: areas }, 0, false) : null;
}

/** The containers and the step that run now, from the outside in; empty when nothing runs. */
export function runningPath(tree) {
  const walk = (items) => {
    for (const item of items ?? []) {
      if (isOff(item)) continue;
      const inner = exposureRow(item) ? [] : walk(item?.Items);
      if (inner.length || item?.Status === 'RUNNING') return [item, ...inner];
    }
    return [];
  };
  return walk((tree ?? []).slice(1));
}

/**
 * What a running sequence can always tell: the step, the exposures of its block and the loops
 * around it.
 * @returns {{ step: object, row: object|null,
 *   loops: { id: string, name: string, pass: number|null, passes: number|null,
 *     secondsLeft: number|null }[] } | null} row: exposureRow() of the step; loops from the inside
 *   out, pass and passes for a counted loop, secondsLeft for one with a time limit
 */
export function runningProgress(tree) {
  const path = runningPath(tree);
  const step = path.at(-1);
  if (!step) return null;
  const row = exposureRow(step);
  const loops = path
    .slice(0, -1)
    .reverse()
    .map((container) => {
      const loop = { id: container.Id, name: itemDisplayName(container) };
      let pass = null;
      let passes = null;
      let secondsLeft = null;
      for (const condition of container.Conditions ?? []) {
        if (isOff(condition)) continue;
        const type = typeOf(condition);
        if (type === LOOP_CONDITION_TYPE && finite(condition.Iterations) > 1) {
          passes = finite(condition.Iterations);
          pass = Math.min((finite(condition.CompletedIterations) ?? 0) + 1, passes);
        } else if ([TIME_CONDITION_TYPE, TIME_SPAN_CONDITION_TYPE].includes(type)) {
          const left = spanSeconds(condition.RemainingTime);
          if (left !== null) secondsLeft = Math.min(secondsLeft ?? Infinity, left);
        }
      }
      return { ...loop, pass, passes, secondsLeft };
    })
    .filter(({ passes, secondsLeft }) => passes !== null || secondsLeft !== null);
  return { step, row, loops };
}

const PAST_STATUSES = new Set(['FINISHED', 'SKIPPED']);

/** Whether the sequence ran to its end: every area that has steps is through. */
export function sequenceRanThrough(tree) {
  const areas = (tree ?? []).slice(1).filter((area) => area?.Items?.length);
  return areas.length > 0 && areas.every((area) => PAST_STATUSES.has(area.Status));
}

/** Whether there is anything to image. Cooling and parking alone are not worth a start. */
export function sequenceHasSteps(tree) {
  const areas = (tree ?? []).slice(1);
  const targets = areas.filter((area) => typeOf(area) === TARGET_AREA_TYPE);
  return (targets.length ? targets : areas).some((area) =>
    area?.Items?.some((item) => !isOff(item))
  );
}

// Beyond the containers: steps known not to take a picture. Expressions may hide steps of their own.
const PICTURELESS_STEPS = /^NINA\.Sequencer\.SequenceItem\.Utility\.WaitFor\w+$/;
const EXPRESSION_STEPS = /^NINA\.Sequencer\.SequenceItem\.Expressions\./;

/**
 * Whether the sequence certainly takes no picture. False as soon as one step is unknown: a
 * plugin's instruction, a script or a flat routine may expose on its own.
 */
export function sequenceTakesNoPictures(tree) {
  const pictureless = (item) => {
    if (isOff(item)) return true;
    const type = typeOf(item);
    if (type === SMART_EXPOSURE_TYPE || type === TAKE_MANY_EXPOSURES_TYPE) return false;
    if (PLAIN_CONTAINERS.has(type) || type === `${SEQ}.Container.SequenceRootContainer`) {
      return (item.Items ?? []).every(pictureless);
    }
    if (EXPRESSION_STEPS.test(type)) return false;
    return RAMP_TYPES.has(type) || SHORT_STEPS.test(type) || PICTURELESS_STEPS.test(type);
  };
  // The entry with the global triggers is no step
  const areas = (Array.isArray(tree) ? tree : []).filter((entry) => !entry?.GlobalTriggers);
  return areas.length > 0 && areas.every(pictureless);
}

function collect(tree, matches) {
  const found = [];
  const walk = (items) => {
    for (const item of items ?? []) {
      if (isOff(item)) continue;
      if (matches(typeOf(item))) found.push(item);
      walk(item?.GlobalTriggers);
      walk(item?.Triggers);
      walk(item?.Items);
    }
  };
  walk(tree);
  return found;
}

/** The enabled meridian flip triggers, wherever they sit. */
export function meridianFlipTriggers(tree) {
  return collect(tree, (type) => type === MERIDIAN_FLIP_TRIGGER_TYPE);
}

/** Whether the last step that dealt with guiding, of those that are through, started it. */
export function guidingWasStarted(tree) {
  const through = collect(
    tree,
    (type) => type === START_GUIDING_TYPE || type === STOP_GUIDING_TYPE
  ).filter(({ Status }) => Status === 'FINISHED');
  return through.length > 0 && typeOf(through[through.length - 1]) === START_GUIDING_TYPE;
}

/**
 * Whether the sequence certainly takes light frames without ever starting to guide. Plugins, scripts
 * and expressions may start it out of sight, so one of them is enough to say nothing.
 */
export function sequenceImagesUnguided(tree) {
  const has = (matches) => collect(tree, matches).length > 0;
  const lights = collect(tree, (type) => EXPOSURE_TYPES.has(type)).some(
    ({ ImageType }) => ImageType === 'LIGHT'
  );
  return (
    lights &&
    !has((type) => type === START_GUIDING_TYPE) &&
    !has(
      (type) =>
        type &&
        (!type.startsWith(`${SEQ}.`) ||
          EXPRESSION_STEPS.test(type) ||
          type === `${SEQ}.SequenceItem.Utility.ExternalScript`)
    )
  );
}

/** Clock time in so many seconds, to the nearest minute, so a poll does not make it flicker. */
export function clockIn(seconds) {
  return formatClock(Date.now() + seconds * 1000 + 30000);
}
