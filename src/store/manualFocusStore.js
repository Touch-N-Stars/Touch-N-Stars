import { computed, ref, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import i18n from '@/i18n';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useImagetStore } from '@/store/imageStore';
import { useCameraStore } from '@/store/cameraStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useToastStore } from '@/store/toastStore';
import { POSITION_TOLERANCE, readFocuser } from '@/composables/useFocusFrame';
import { reportBackendRefusal } from '@/utils/backendErrors';

// Rough focusing with a motor focuser on the start page of the simple mode: pictures in a loop,
// and the focuser is driven between them. A picture is never taken while the focuser moves.
// A store, because turning the phone builds the page anew: the controls and a running move stay.

const POLL_MS = 500;
const MOVE_TIMEOUT_MS = 120000;
// Readings in a row without movement. NINA compensates backlash in legs, and IsMoving can drop
// between them, so one quiet reading does not mean that the focuser has arrived.
const STILL_READINGS = 2;
// Readings without arriving or without an answer, after which the move counts as failed. Long
// enough for the moment between the command and the first movement.
const STUCK_READINGS = 10;
// An aborted exposure takes a moment to disappear from the polled camera state.
const CAMERA_IDLE_TIMEOUT_MS = 40000;
// How long the page may be gone before the pictures end, see detach()
const REMOUNT_GRACE_MS = 1000;
// N.I.N.A.'s default, for a profile that does not say
const DEFAULT_AF_STEP = 10;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The small and the big step, the same ones as on the focus page. */
export function manualFocusSteps(afStepSize) {
  const step = Number(afStepSize) > 0 ? Number(afStepSize) : DEFAULT_AF_STEP;
  return { small: Math.max(1, Math.round(step / 2)), big: Math.max(1, Math.round(step * 5)) };
}

export const useManualFocusStore = defineStore('manualFocusStore', () => {
  const store = apiStore();
  const cameraStore = useCameraStore();
  const sequenceStore = useSequenceStore();
  const toastStore = useToastStore();

  const imageStore = useImagetStore();
  // A paused or failed capture can leave an older picture on screen indefinitely.
  const pictureOutdated = ref(false);
  const ending = ref(false);
  const active = ref(false);
  const moving = ref(false);
  const stopping = ref(false);
  const position = ref(null);
  // The image store publishes the URL before it requests the new statistics.
  const previousStats = shallowRef(null);
  watch(
    () => imageStore.imageData,
    (url) => {
      if (!url || !active.value || !cameraStore.isLooping || moving.value) return;
      previousStats.value = store.lastImageStats;
      pictureOutdated.value = false;
    },
    { flush: 'sync' }
  );

  const previewStats = computed(() =>
    active.value &&
    !pictureOutdated.value &&
    !moving.value &&
    imageStore.imageData &&
    store.lastImageStats !== previousStats.value
      ? store.lastImageStats
      : null
  );
  const previewHfr = computed(() => {
    const value = Number(previewStats.value?.HFR);
    return Number.isFinite(value) && value > 0 ? value : null;
  });

  // Raised by everything that makes a waiting run obsolete
  let currentRun = 0;
  // The page showing the controls, null without one
  let startPictures = null;
  let detachTimer = null;

  const available = computed(() =>
    Boolean(
      store.focuserInfo.Connected &&
      store.cameraInfo.Connected &&
      !store.focuserAfInfo?.autofocus_running &&
      !sequenceStore.sequenceRunning
    )
  );
  const steps = computed(() =>
    manualFocusSteps(store.profileInfo?.FocuserSettings?.AutoFocusStepSize)
  );

  // The polled position lags behind, so the readings of a move win until the next change.
  watch(
    () => store.focuserInfo.Position,
    (value) => {
      if (!moving.value) position.value = value ?? null;
    },
    { immediate: true }
  );

  async function endPictures() {
    const taking = cameraStore.isLooping || cameraStore.loading || store.cameraInfo.IsExposing;
    // Cleared first, so no further picture starts while the abort is on its way
    cameraStore.isLooping = false;
    return !taking || cameraStore.abortExposure(apiService);
  }

  /**
   * Waits until the focuser stands still, at `target` unless that is null or it was stopped.
   * Resolves to '' or to what went wrong: 'lost' or 'notReached'.
   */
  async function waitUntilStill(target) {
    const deadline = Date.now() + MOVE_TIMEOUT_MS;
    let last = null;
    let still = 0;
    let silent = 0;
    for (;;) {
      const focuser = await readFocuser().catch(() => ({}));
      if (focuser.Connected === false) return 'lost';
      const now = Number(focuser.Position);
      if (!focuser.Connected || !Number.isFinite(now)) {
        if (++silent >= STUCK_READINGS) return 'lost';
        still = 0;
      } else {
        silent = 0;
        position.value = now;
        const quiet =
          !focuser.IsMoving &&
          !focuser.IsSettling &&
          last !== null &&
          Math.abs(now - last) <= POSITION_TOLERANCE;
        still = quiet ? still + 1 : 0;
        last = now;
        const arrived =
          target === null || stopping.value || Math.abs(now - target) <= POSITION_TOLERANCE;
        if (arrived && still >= STILL_READINGS) return '';
        if (still >= STUCK_READINGS) return 'notReached';
      }
      if (Date.now() > deadline) return 'notReached';
      await sleep(POLL_MS);
    }
  }

  function isCurrent(run) {
    return run === currentRun && active.value && available.value;
  }

  // Recheck after each request. The camera or plan can change while we wait.
  async function drive(offset, run) {
    if (offset === 0) return waitUntilStill(null);
    // Fresh, not from the store: right after a move the polled position is still the old one
    const focuser = await readFocuser().catch(() => ({}));
    if (!isCurrent(run)) return;
    const from = Number(focuser.Position);
    if (!focuser.Connected || !Number.isFinite(from)) return 'lost';
    // PINS stops at its limit by itself; a target beyond it would never be reached
    const max = Number(focuser.MaxStep) > 0 ? Number(focuser.MaxStep) : Infinity;
    const target = Math.min(max, Math.max(0, Math.round(from + offset)));
    if (target === from || stopping.value) return waitUntilStill(null);
    const response = await apiService.moveFocuser(target);
    if (reportBackendRefusal(response, 'components.backendErrors.focuserMove')) return 'reported';
    // Stop was tapped while the command was on its way, so it may have arrived before it
    if (stopping.value) await apiService.focusAction('stop-move');
    return waitUntilStill(target);
  }

  function report(failure) {
    if (failure === 'reported') return;
    const { t } = i18n.global;
    toastStore.showToast({
      type: 'error',
      title: t('components.backendErrors.focuserMove'),
      message: t(`components.simpleMode.manualFocus.${failure}`, {
        position: position.value ?? '–',
      }),
    });
  }

  async function waitForCamera(run) {
    const deadline = Date.now() + CAMERA_IDLE_TIMEOUT_MS;
    while (store.cameraInfo.IsExposing || cameraStore.loading) {
      if (run !== currentRun || Date.now() > deadline) return;
      await sleep(100);
    }
  }

  // Ends the running picture, drives, and goes on with a new one once the focuser stands.
  async function run(offset) {
    if (moving.value || ending.value) return;
    const thisRun = ++currentRun;
    moving.value = true;
    stopping.value = false;
    let failure;
    try {
      if (!(await endPictures()) || !isCurrent(thisRun)) return;
      pictureOutdated.value = true;
      failure = await drive(offset, thisRun);
    } catch (error) {
      console.error('[Manual focus] move failed', error);
      failure = 'lost';
    } finally {
      moving.value = false;
      stopping.value = false;
    }
    if (!startPictures || !isCurrent(thisRun)) return;
    if (failure) return report(failure);
    await waitForCamera(thisRun);
    if (!isCurrent(thisRun) || !startPictures) return;
    if (store.cameraInfo.IsExposing || cameraStore.loading) return report('cameraBusy');
    startPictures();
  }

  function start() {
    if (active.value || !available.value) return;
    active.value = true;
    pictureOutdated.value = true;
    // The focuser may still be on its way, e.g. back from a cancelled autofocus
    return run(0);
  }

  function move(offset) {
    if (!active.value || !offset) return;
    return run(offset);
  }

  async function stop() {
    if (!moving.value || stopping.value) return;
    stopping.value = true;
    const response = await apiService.focusAction('stop-move');
    if (reportBackendRefusal(response, 'components.backendErrors.focuserStop')) {
      stopping.value = false;
    }
  }

  // Keep the controls available for a retry if the camera cannot stop.
  async function finish() {
    if (!active.value || moving.value || ending.value) return false;
    ending.value = true;
    const run = ++currentRun;
    try {
      if (!(await endPictures()) || !isCurrent(run)) return false;
      leave();
      return true;
    } finally {
      ending.value = false;
    }
  }

  /** Puts the controls away. The pictures are left to the caller, see close(). */
  function leave() {
    currentRun++;
    active.value = false;
    pictureOutdated.value = false;
    previousStats.value = null;
  }

  function close() {
    leave();
    return endPictures();
  }

  // An autofocus or the plan took over, or a device dropped out
  watch(available, (value) => {
    if (value || !active.value) return;
    leave();
    cameraStore.isLooping = false;
  });

  /** The page is there. `start` takes test pictures in a loop. */
  function attach(start) {
    clearTimeout(detachTimer);
    startPictures = start;
  }

  /** The page is gone: without it coming back (the phone was only turned), the pictures end. */
  function detach() {
    clearTimeout(detachTimer);
    detachTimer = setTimeout(() => {
      startPictures = null;
      if (active.value) close();
    }, REMOUNT_GRACE_MS);
  }

  return {
    active,
    pictureOutdated,
    previewStats,
    previewHfr,
    ending,
    available,
    moving,
    stopping,
    position,
    steps,
    start,
    move,
    stop,
    finish,
    close,
    attach,
    detach,
  };
});
