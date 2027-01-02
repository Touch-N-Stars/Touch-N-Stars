import { computed, onScopeDispose, ref, watch } from 'vue';
import { useCurrentActivity } from '@/composables/useActivity';
import { useFramingStore } from '@/store/framingStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { apiStore } from '@/store/store';
import { centeringAttempts, centeringPhase, centeringStatus } from '@/utils/centeringRun';

// N.I.N.A. leaves its window open for ten seconds, solving starts well before that
const REST_MS = 5000;

/**
 * The slew with centering that N.I.N.A.'s plate solving window shows. Lives as long as its caller,
 * which has to be there while the window is minimized.
 * @param {import('vue').Ref<object|null>} dialog  the window, null without one
 */
export function useCenteringRun(dialog) {
  const store = apiStore();
  const framingStore = useFramingStore();
  const sequenceStore = useSequenceStore();

  const attempts = computed(() => centeringAttempts(dialog.value));
  const status = computed(() => centeringStatus(dialog.value));
  const tolerance = computed(() => (store.profileInfo?.PlateSolveSettings?.Threshold || 1) * 60);

  const ended = ref(null);
  // The run was started here, so its name and its answer are known
  const own = ref(false);
  // The mount is where it was sent to, now N.I.N.A. takes a picture and solves it
  const checking = ref(false);
  const resting = ref(false);
  // What N.I.N.A. says while it slews, in its language: whatever comes next is not the slew
  let slewStatus = null;
  // The same for PINS' progress messages, which carry the name of the mount
  const activity = useCurrentActivity();
  let mountSource = null;
  let mountReported = false;

  function begin() {
    ended.value = null;
    own.value = framingStore.isSlewingAndCentering;
    checking.value = false;
    resting.value = false;
    slewStatus = attempts.value.length ? null : status.value || null;
    mountSource = null;
    mountReported = false;
  }

  function correct() {
    checking.value = false;
    slewStatus = null;
    mountReported = false;
  }

  watch(
    () => Boolean(dialog.value),
    (open) => open && begin(),
    { immediate: true }
  );
  watch(
    () => attempts.value.length,
    (count, before) => {
      // The next run may use the window of the one before
      if (count < before) begin();
      else if (attempts.value[count - 1]?.distance > tolerance.value) correct();
      // The same position again
      else if (count && !attempts.value[count - 1].solved) checking.value = true;
    }
  );
  // A solved picture gets its distance in a second message
  watch(
    () => attempts.value.slice(-1)[0]?.distance,
    (distance) => {
      if (distance > tolerance.value) correct();
    }
  );

  watch(
    () => framingStore.isSlewingAndCentering,
    (going) => {
      if (going) {
        begin();
      } else if (own.value && dialog.value && !ended.value) {
        const result = framingStore.lastSlewResult;
        // Not every slew from the app leaves a result
        const isOfThisRun = result && result.atMs >= (framingStore.lastTarget?.atMs ?? 0);
        if (isOfThisRun) ended.value = result.ok ? 'ok' : 'failed';
      }
    }
  );
  watch(
    () => framingStore.slewStops,
    () => (ended.value = 'cancelled'),
    { flush: 'sync' }
  );
  watch(
    () => sequenceStore.sequenceRunning,
    (running) => {
      if (!running && !own.value && !ended.value) ended.value = 'cancelled';
    }
  );

  watch(
    () => store.mountIsSlewing,
    (slewing) => {
      if (slewing) {
        checking.value = false;
        slewStatus = status.value;
        if (!attempts.value.length) mountSource = activity.value?.source ?? mountSource;
      } else if (slewStatus !== null && status.value !== slewStatus) {
        checking.value = true;
      }
    },
    { immediate: true }
  );
  // The mount reports its arrival before the settle time is over, and a short correction falls
  // between two polls. N.I.N.A. has no status while it takes the picture.
  watch(status, (text) => {
    if (store.mountIsSlewing) return;
    if (text && slewStatus === null && !attempts.value.length) slewStatus = text;
    if (!text || (slewStatus !== null && text !== slewStatus)) checking.value = true;
  });
  watch(
    () => activity.value?.source,
    (source) => {
      if (!source) return;
      if (!attempts.value.length) mountSource ??= source;
      if (source === mountSource) mountReported = true;
      else if (mountReported && !store.mountIsSlewing) checking.value = true;
    }
  );
  watch(
    () => store.cameraInfo?.IsExposing,
    (exposing) => {
      if (exposing) checking.value = true;
    }
  );

  const rotating = computed(() =>
    Boolean(store.rotatorInfo?.Connected && store.rotatorInfo.IsMoving)
  );

  let restTimer = null;
  watch(
    () => [
      attempts.value.length,
      status.value,
      store.mountIsSlewing ||
        rotating.value ||
        Boolean(store.cameraInfo?.IsExposing || activity.value) ||
        (own.value && framingStore.isSlewingAndCentering),
    ],
    ([, , busy]) => {
      clearTimeout(restTimer);
      resting.value = false;
      if (!busy) restTimer = setTimeout(() => (resting.value = true), REST_MS);
    }
  );
  onScopeDispose(() => clearTimeout(restTimer));

  const phase = computed(() =>
    centeringPhase({
      attempts: attempts.value,
      tolerance: tolerance.value,
      maxTries: store.profileInfo?.PlateSolveSettings?.NumberOfAttempts,
      ended: ended.value,
      resting: resting.value,
    })
  );

  const step = computed(() => {
    if (rotating.value) return 'rotate';
    if (checking.value) return 'check';
    return attempts.value.length ? 'correct' : 'slew';
  });

  const targetName = computed(() => (own.value ? framingStore.lastTarget?.name || '' : ''));

  return { attempts, status, tolerance, phase, step, targetName };
}
