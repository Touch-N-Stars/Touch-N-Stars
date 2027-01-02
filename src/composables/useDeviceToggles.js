import { onBeforeUnmount, reactive } from 'vue';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { wait } from '@/utils/utils';

const CONFIRM_INTERVAL_MS = 500;
// 15 s: NINA reads a device every 2 s by default, slow serial devices take longer
const CONFIRM_ATTEMPTS = 30;

/**
 * Immediate feedback for on/off switches of a device. NINA answers a command at once but reports
 * the new state only after it has read the device again, and the app sees that with its next 2 s
 * poll. So the switch shows the requested state right away, marked as pending, and the device is
 * asked more often until it confirms. Without a confirmation the reported state comes back.
 * @param {string} device key for refreshDeviceInfo() in the store, e.g. 'flatdevice'
 * @param {string} errorKey title of the toast when the backend refuses
 */
export function useDeviceToggles(device, errorKey) {
  const store = apiStore();
  const requested = reactive(new Map());
  let unmounted = false;
  onBeforeUnmount(() => (unmounted = true));

  const isPending = (key) => requested.has(key);
  const shown = (key, reported) => (requested.has(key) ? requested.get(key) : Boolean(reported));

  /**
   * Flips one switch; ignored while it is still pending.
   * @param {string|number} key which switch of the device
   * @param {() => boolean} read the state the device reports
   * @param {(on: boolean) => Promise<object>} send the command
   */
  async function toggle(key, read, send) {
    if (requested.has(key)) return;
    const target = !read();
    requested.set(key, target);
    try {
      if (reportBackendRefusal(await send(target), errorKey)) return;
      for (let attempt = 0; attempt < CONFIRM_ATTEMPTS && !unmounted; attempt++) {
        await store.refreshDeviceInfo(device);
        if (Boolean(read()) === target) return;
        await wait(CONFIRM_INTERVAL_MS);
      }
    } finally {
      requested.delete(key);
    }
  }

  return { shown, isPending, toggle };
}
