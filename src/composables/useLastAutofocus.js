import { computed, onMounted, ref, watch } from 'vue';
import apiService from '@/services/apiService';
import { useAutofocusStore } from '@/store/autofocusStore';
import { useLogStore } from '@/store/logStore';
import { apiStore } from '@/store/store';
import { lastAfFinishTime, wasAfCancelled } from '@/utils/afStatusLog';

// N.I.N.A. writes a report before it judges the result, and nothing in it says how that went. Once
// the next run is cancelled or the backend restarts, only the app still knows: the timestamps of the
// reports of runs without a focus, the newest last.
const STORAGE_KEY = 'tns.autofocus.failedReports';
const KEPT_REPORTS = 10;
const failedReports = ref(readFailedReports());

function readFailedReports() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function markReport(timestamp, isFailed) {
  if (failedReports.value.includes(timestamp) === isFailed) return;
  const others = failedReports.value.filter((other) => other !== timestamp);
  failedReports.value = isFailed ? [...others, timestamp].slice(-KEPT_REPORTS) : others;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(failedReports.value));
}

/**
 * Whether the last run found no focus. The plugin's autofocus info knows how a run ended, but it
 * keeps the error of a run through a later good one of the sequence. AUTOFOCUS-FINISHED only comes
 * after a good run. A run the user cancelled counts as an error there: the focus before still holds.
 * After a reload only the log knows about that.
 */
export function useAutofocusFailed() {
  const store = apiStore();
  const autofocusStore = useAutofocusStore();
  const logStore = useLogStore();
  return computed(() => {
    if (store.focuserAfInfo?.afError !== true) return false;
    if (store.afCancelled || autofocusStore.isFinished) return false;
    const { logs } = logStore.LogsInfo;
    return !wasAfCancelled(logs, { kind: 'failed', timestamp: lastAfFinishTime(logs) });
  });
}

/**
 * The last autofocus run, read from the backend, so one from the focus page or by the sequence
 * counts too.
 */
export function useLastAutofocus() {
  const store = apiStore();
  const autofocusStore = useAutofocusStore();
  const timestamp = ref(null);

  async function refresh() {
    if (!store.focuserInfo.Connected) return;
    const response = await apiService.focuserLastAf();
    timestamp.value = response?.Success ? (response.Response?.Timestamp ?? null) : null;
  }
  watch(
    () => store.focuserAfInfo?.autofocus_running,
    (running, wasRunning) => {
      if (wasRunning && !running) refresh();
    }
  );
  watch(() => store.focuserInfo.Connected, refresh);
  onMounted(refresh);

  // Is the report one of the run that ended last? A cancelled run has one if an earlier attempt of it
  // found no focus. The start of a run is known a moment before or after its end, hence the watch.
  watch(
    () => [
      timestamp.value,
      autofocusStore.lastStartTime,
      autofocusStore.isFinished,
      store.focuserAfInfo?.afError,
      store.focuserAfInfo?.autofocus_running,
    ],
    ([report, startedAt, isGood, isError, isRunning]) => {
      if (isRunning || !(Date.parse(report) >= Date.parse(startedAt))) return;
      if (isGood) markReport(report, false);
      else if (isError) markReport(report, true);
    },
    { immediate: true }
  );

  const lastRunFailed = useAutofocusFailed();
  const failed = computed(
    () => lastRunFailed.value || failedReports.value.includes(timestamp.value)
  );

  return { timestamp, failed };
}
