import { computed, ref, watch } from 'vue';
import apiPinsService from '@/services/apiPinsService';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { isSameRig, isUpdateCheckDue, pendingKey } from '@/utils/pinsUpdateCheck';
import appVersion from '@/version';

const RECORD_KEY = 'tns.pins.updates';
const DISMISSED_KEY = 'tns.pins.updates.dismissed';

// Module-level so the updates page, the software page (repository switch), the reminder and the
// navigation share one result. Switching the rig reloads the app.
const updatesCheckResult = ref(null);
const isCheckingUpdates = ref(false);
// The reason of the last failed check; an empty package list must not read as "up to date".
const updatesCheckError = ref('');
const dismissedUpdates = ref(localStorage.getItem(DISMISSED_KEY));

/** What the last check found. */
export const availableUpdatePackages = computed(() =>
  (updatesCheckResult.value?.packages ?? []).filter((pkg) => pkg.updateAvailable)
);

/** Whether the start pages point to the updates: until "Later", and again for newer ones. */
export const updatesAnnounced = computed(
  () =>
    availableUpdatePackages.value.length > 0 &&
    pendingKey(availableUpdatePackages.value) !== dismissedUpdates.value
);

export function dismissUpdates() {
  dismissedUpdates.value = pendingKey(availableUpdatePackages.value);
  localStorage.setItem(DISMISSED_KEY, dismissedUpdates.value);
}

const currentRig = () => ({
  host: useSettingsStore().connection.ip || window.location.hostname,
  pinsVersion: apiStore().currentPinsVersion,
});

function readRecord() {
  try {
    return JSON.parse(localStorage.getItem(RECORD_KEY));
  } catch {
    return null;
  }
}

async function fetchUpdates() {
  const rig = currentRig();
  const result = await apiPinsService.getPinsUpdatesCheck();
  if (!Array.isArray(result?.packages)) throw new Error('no package list');
  updatesCheckResult.value = result;
  updatesCheckError.value = '';
  localStorage.setItem(
    RECORD_KEY,
    JSON.stringify({ ...rig, appVersion, at: Date.now(), packages: result.packages })
  );
}

/**
 * The check nobody asked for: takes over what an earlier one found and asks the daemon only when
 * it is due. A failure stays silent, a rig in the field has no internet.
 * @returns {Promise<{ checked: boolean, appUpdated: boolean }>}
 */
export async function checkUpdatesIfDue({ force = false } = {}) {
  const record = readRecord();
  const rig = currentRig();
  if (!updatesCheckResult.value && isSameRig(record, rig) && Array.isArray(record.packages)) {
    updatesCheckResult.value = {
      packages: record.packages,
      checkedAt: new Date(record.at).toISOString(),
    };
  }
  const outcome = {
    checked: false,
    appUpdated: Boolean(record) && record.appVersion !== appVersion,
  };
  const due = force || isUpdateCheckDue(record, { ...rig, appVersion, now: Date.now() });
  if (!due || isCheckingUpdates.value) return outcome;

  isCheckingUpdates.value = true;
  try {
    await fetchUpdates();
    outcome.checked = true;
  } catch (error) {
    console.warn('[PINS] Update check failed:', error?.message);
  } finally {
    isCheckingUpdates.value = false;
  }
  return outcome;
}

/** Pending system package updates on the PINS host. */
export function usePinsUpdates({ t, runner, loadOnPins = false }) {
  const store = apiStore();
  const { appendLog, getIp } = runner;

  async function checkUpdates() {
    if (!getIp() || isCheckingUpdates.value) return;

    isCheckingUpdates.value = true;
    try {
      await fetchUpdates();
    } catch (error) {
      console.error(error);
      updatesCheckResult.value = null;
      updatesCheckError.value = t('plugins.pins.logs.updateCheckFailed', {
        message: error.message,
      });
      appendLog(updatesCheckError.value);
    } finally {
      isCheckingUpdates.value = false;
    }
  }

  if (loadOnPins) {
    watch(
      () => store.isPINS,
      (isPins) => {
        if (isPins) checkUpdates();
      },
      { immediate: true }
    );
  }

  return {
    updatesCheckResult,
    isCheckingUpdates,
    updatesCheckError,
    availableUpdatePackages,
    checkUpdates,
  };
}
