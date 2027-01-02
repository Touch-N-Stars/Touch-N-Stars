import { onBeforeUnmount, ref, watch } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useHaptics } from '@/composables/useHaptics';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { hasStarted } from '@/utils/domeState';
import { wait } from '@/utils/utils';

const CHECK_INTERVAL_MS = 500;
// 20 s without any movement: N.I.N.A. reads the dome every 2 s, slow drivers take longer
const IDLE_CHECKS = 40;

const errorKey = (action) => `components.dome.control.errors.${action}`;

/**
 * Commands of the dome page. N.I.N.A. answers a movement before it has decided whether to carry it
 * out (unsafe weather, mount not parked), so a command stays pending until the dome shows it.
 */
export function useDomeControl() {
  const store = apiStore();
  const { notifySuccess, notifyError } = useHaptics();
  /** The movement that was asked for and does not show yet */
  const pending = ref(null);
  /** The movement that never showed */
  const unanswered = ref(null);
  let latest = 0;
  let unansweredAzimuth;
  onBeforeUnmount(() => (latest = -1));

  watch(
    () => store.domeInfo,
    (dome) => {
      if (unanswered.value && hasStarted(unanswered.value, dome, unansweredAzimuth)) {
        unanswered.value = null;
      }
    }
  );

  function accepted(response, action) {
    if (reportBackendRefusal(response, errorKey(action))) {
      notifyError();
      return false;
    }
    // Canceled on app resume: says nothing about the dome
    return Boolean(response?.Success);
  }

  /** Sends open, close, home, park or slew and waits until the dome moves. */
  async function move(action, azimuth) {
    const id = ++latest;
    const replaced = () => id !== latest;
    pending.value = action;
    unanswered.value = null;
    try {
      const path = action === 'slew' ? `slew?waitToFinish=false&azimuth=${azimuth}` : action;
      const response = await apiService.domeAction(path);
      if (replaced() || !accepted(response, action)) return;
      for (let idle = 0; idle < IDLE_CHECKS;) {
        await store.refreshDeviceInfo('dome');
        if (replaced() || !store.domeInfo.Connected) return;
        if (hasStarted(action, store.domeInfo, azimuth)) {
          notifySuccess();
          return;
        }
        // The profile can have the mount or the dome parked before the shutter moves
        if (!store.domeInfo.Slewing && !store.mountInfo.Slewing) idle++;
        await wait(CHECK_INTERVAL_MS);
        if (replaced()) return;
      }
      unanswered.value = action;
      unansweredAzimuth = azimuth;
      notifyError();
    } finally {
      if (!replaced()) pending.value = null;
    }
  }

  /** Stops every movement of the dome and ends the following. Never waits for another command. */
  async function stop() {
    latest++;
    pending.value = null;
    unanswered.value = null;
    if (accepted(await apiService.domeAction('stop'), 'stop')) {
      notifySuccess();
      await store.refreshDeviceInfo('dome');
    }
  }

  /** Commands without a movement: sync, set-park-position. Resolves true when accepted. */
  async function send(path, action) {
    const done = accepted(await apiService.domeAction(path), action);
    if (done) notifySuccess();
    return done;
  }

  return { pending, unanswered, move, stop, send };
}
