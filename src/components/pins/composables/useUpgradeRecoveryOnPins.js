import { watch } from 'vue';
import { storeToRefs } from 'pinia';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';
import { usePinsStore } from '@/store/pinsStore';
import { usePinsUpgradeTracker } from './usePinsUpgradeTracker';

/**
 * Resumes a PINS system upgrade that outlived an app restart, whichever page the app
 * starts on. Otherwise only the PINS Update tab and the setup wizard restore the tracker,
 * so a restart anywhere else showed nothing while the upgrade kept running.
 *
 * The run state itself is not persisted (pinsStore); the tracker rebuilds it from its own
 * saved job, which belongs to one rig, and polls the daemon until the final result.
 * Returns the watcher's stop handle.
 */
export function useUpgradeRecoveryOnPins({ t }) {
  const store = apiStore();
  const settingsStore = useSettingsStore();
  const pinsStore = usePinsStore();
  const { terminalStatus: status, activeOperation, currentJobId: jobId } = storeToRefs(pinsStore);

  const { restoreUpgradeState } = usePinsUpgradeTracker({
    t,
    appendLog: (message) => pinsStore.appendTerminalLog(message),
    pinsStore,
    status,
    jobId,
    activeOperation,
    getIp: () => settingsStore.connection.ip || window.location.hostname,
    shouldWaitForApiRecovery: () => !store.isBackendReachable,
  });

  return watch(
    () => store.isPINS,
    (isPins) => {
      if (isPins) restoreUpgradeState();
    },
    { immediate: true }
  );
}
