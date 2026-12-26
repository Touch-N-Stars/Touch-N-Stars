import { computed, onMounted, ref, watch } from 'vue';
import apiService from '@/services/apiService';
import { useAutofocusStore } from '@/store/autofocusStore';
import { useLogStore } from '@/store/logStore';
import { apiStore } from '@/store/store';
import { lastAfFinishTime, selectAfStatusEntries, wasAfCancelled } from '@/utils/afStatusLog';
import {
  autofocusResult,
  describeAutofocusRun,
  endOfLastRun,
  restoredPosition,
} from '@/utils/autofocusRun';

/**
 * The autofocus run on display.
 * @param {import('vue').Ref<object|null>} hfRun  Hocus Focus' live run, as AfShowGraph reports it
 */
export function useAutofocusRun(hfRun) {
  const store = apiStore();
  const logStore = useLogStore();
  const autofocusStore = useAutofocusStore();

  const logEntries = computed(() => selectAfStatusEntries(logStore.LogsInfo.logs, Infinity));
  const lastLogEntry = computed(() => logEntries.value.slice(-1)[0] ?? null);
  // Not always the last line: after a failure the focuser moves back
  const finishEntry = computed(
    () =>
      logEntries.value
        .filter(({ kind }) => kind === 'complete' || kind === 'failed')
        .slice(-1)[0] ?? null
  );

  // When the view opens, log and events may still end with the previous run: its end says nothing
  // about this one. Unless it has just ended: N.I.N.A. leaves its window open for ten seconds, in
  // which a minimized one may be opened again.
  const lastEnd = endOfLastRun({
    startTime: autofocusStore.lastStartTime,
    finishTime: autofocusStore.lastFinishTime,
    finishLogTime: lastAfFinishTime(logStore.LogsInfo.logs),
  });
  const sinceEnd = Date.now() - lastEnd;
  const justFinished =
    lastEnd !== null &&
    sinceEnd >= 0 &&
    sinceEnd < 12000 &&
    !store.focuserAfInfo?.autofocus_running;
  const oldFinish = justFinished ? null : (finishEntry.value?.timestamp ?? null);
  // The log is not loaded yet when the window opens by itself. A run that is known for a while but
  // not going on has ended too.
  const isOver =
    lastEnd !== null ||
    (!store.focuserAfInfo?.autofocus_running && Date.now() - autofocusStore.startSeenAt > 5000);
  const oldRun = isOver && !justFinished ? autofocusStore.lastStartTime : null;
  const seenRunning = ref(false);
  // The plugin clears its error only when a run is started through it. During one of a sequence it
  // still reports the failure before.
  const errorIsOld = ref(false);
  watch(
    () => store.focuserAfInfo?.autofocus_running,
    (running) => {
      if (!running) return;
      seenRunning.value = true;
      errorIsOld.value = !!store.focuserAfInfo.afError;
    },
    { immediate: true }
  );
  const eventsAreCurrent = computed(
    () => oldRun === null || autofocusStore.lastStartTime !== oldRun
  );

  const finish = computed(() => {
    const info = store.focuserAfInfo;
    if (info?.autofocus_running) return null;
    if (finishEntry.value && finishEntry.value.timestamp !== oldFinish) {
      return finishEntry.value.kind;
    }
    if (seenRunning.value && info?.afError && !errorIsOld.value) return 'failed';
    if (eventsAreCurrent.value && autofocusStore.isFinished) return 'complete';
    return null;
  });

  // From the store, newest first: Hocus Focus sorts the points of its run by position
  const lastHfr = computed(() =>
    eventsAreCurrent.value ? (autofocusStore.points[0]?.HFR ?? null) : null
  );

  const run = computed(() =>
    describeAutofocusRun({
      hfRun: hfRun.value,
      events: eventsAreCurrent.value ? autofocusStore.points : [],
      finish: finish.value,
      offsetSteps: store.profileInfo?.FocuserSettings?.AutoFocusInitialOffsetSteps,
      position: store.focuserInfo?.Position,
      lastHfr: lastHfr.value,
    })
  );

  // Without Hocus Focus the result stands in the report N.I.N.A. writes at the end
  const report = ref(null);
  async function loadReport() {
    if (run.value.phase !== 'done' || hfRun.value) return;
    const response = await apiService.focuserLastAf();
    report.value = response?.Success ? response.Response : null;
  }
  watch(() => run.value.phase, loadReport);
  onMounted(loadReport);

  const result = computed(() =>
    run.value.phase === 'done' ? autofocusResult(hfRun.value, report.value) : null
  );

  // The plugin hands out N.I.N.A.'s last line as error text, unless it knows a real reason.
  const errorText = computed(() =>
    errorIsOld.value ? '' : store.focuserAfInfo?.afErrorText || ''
  );
  const cancelled = computed(
    () =>
      run.value.phase === 'failed' &&
      (store.afCancelled || wasAfCancelled(logStore.LogsInfo.logs, finishEntry.value))
  );
  const restoredTo = computed(() => {
    if (run.value.phase !== 'failed') return null;
    return restoredPosition(errorText.value) ?? restoredPosition(finishEntry.value?.message);
  });
  const reason = computed(() =>
    restoredPosition(errorText.value) === null ? errorText.value : ''
  );

  return { run, result, cancelled, restoredTo, reason, lastHfr, lastLogEntry };
}
