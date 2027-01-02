import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { usePolling } from '@/composables/usePolling';
import { setOptimizerProperty, sourcesReady } from './optimizerSources';

export function useOptimizerSession(visible, hocusfocus, emit, L) {
  const api = hocusfocus.optimizer;

  const state = ref(null);
  const requestError = ref('');
  const notice = ref('');
  const savedRuns = ref([]);
  const loadingRuns = ref(false);
  const savingSelection = ref(false);
  const runListFailed = ref(false);
  const syncPending = ref(false);
  const pollError = ref('');
  const editReset = ref(0);
  let generation = 0;
  let listGeneration = 0;

  const step = computed(() => state.value?.Values?.CurrentStep);
  const pending = computed(() => state.value?.PendingConfirmation || null);
  const busy = computed(
    () => !!(state.value?.CommandPending || state.value?.Values?.IsBusy || pending.value)
  );
  const locked = computed(() => savingSelection.value || syncPending.value);
  const canRun = (name) =>
    !locked.value &&
    (!busy.value || name === 'CancelCommand') &&
    !!state.value?.Commands?.[name]?.CanExecute;
  const canStart = computed(
    () =>
      canRun('StartCommand') &&
      (state.value.Values.IsLive || (!loadingRuns.value && !runListFailed.value)) &&
      sourcesReady(state.value, savedRuns.value)
  );

  function message(error) {
    if (error?.includes('OptimizerSelectionChanged')) return L('selectionChanged');
    if (error?.includes('OptimizerMemoryLimit')) return L('memoryLimit');
    return error;
  }

  const errorText = computed(() => {
    const error =
      requestError.value ||
      pollError.value ||
      state.value?.LastCommandError ||
      (state.value?.Values?.HasError ? state.value.Values.ErrorMessage : '');
    return [message(error), syncPending.value && L('syncFailed')].filter(Boolean).join(' ');
  });

  function applyState(next) {
    if (
      next?.Success === false ||
      typeof next?.Active !== 'boolean' ||
      (next.Active && !next.Values)
    ) {
      throw new Error(next?.Error || L('selectionChanged'));
    }
    pollError.value = '';
    syncPending.value = false;
    state.value = next;
    if (!next.Active) {
      polling.stop();
      if (next.LastOutcome === 'accepted') emit('accepted');
      emit('close');
    }
  }

  async function refresh() {
    const ticket = generation;
    try {
      const next = await api.getState();
      if (ticket === generation) applyState(next);
    } catch (error) {
      if (ticket === generation) pollError.value = error.message;
    }
  }

  const polling = usePolling(refresh, 1000, { autoStart: false, immediate: false });

  // A session survives closing the window, a page reload or a sleeping phone.
  async function open() {
    const ticket = ++generation;
    state.value = null;
    requestError.value = '';
    notice.value = '';
    pollError.value = '';
    savingSelection.value = false;
    syncPending.value = false;
    try {
      const current = await api.getState();
      if (ticket !== generation) return;
      if (current?.LastOutcome === 'timedOut') notice.value = L('timedOutNotice');
      const next =
        current?.Active === false && current.Success !== false ? await api.start() : current;
      if (ticket === generation) applyState(next);
    } catch (error) {
      if (ticket === generation) pollError.value = error.message;
    }
    if (ticket === generation && state.value?.Active !== false) polling.start();
  }

  async function loadSavedRuns() {
    const ticket = ++listGeneration;
    loadingRuns.value = true;
    runListFailed.value = false;
    savedRuns.value = [];
    try {
      const result = await hocusfocus.listAutoFocusDirectories();
      if (ticket !== listGeneration) return;
      if (result?.Success === false || !Array.isArray(result?.DirectoryNames)) {
        runListFailed.value = true;
      } else {
        savedRuns.value = result.DirectoryNames;
      }
    } catch {
      if (ticket === listGeneration) runListFailed.value = true;
    } finally {
      if (ticket === listGeneration) loadingRuns.value = false;
    }
  }

  watch(
    [
      visible,
      step,
      () => state.value?.Values?.IsReplay,
      () => state.value?.AutoFocusSavePath,
      () => state.value?.SessionId,
    ],
    ([visible, currentStep, replay]) => {
      listGeneration++;
      savedRuns.value = [];
      if (visible && currentStep === 'SelectSource' && replay) loadSavedRuns();
    }
  );

  // Serialize inputs and commands. An older poll must never overwrite a write. If the response
  // was lost, only a fresh server snapshot can tell us which edits actually took effect.
  async function write(send, { edit = false, end = false } = {}) {
    if (locked.value) return;
    const ticket = ++generation;
    savingSelection.value = true;
    requestError.value = '';
    polling.stop();
    try {
      const next = await send();
      if (ticket !== generation) return;
      if (end && next?.Success) {
        emit('close');
        return;
      }
      applyState(next);
    } catch (error) {
      if (ticket !== generation) return;
      requestError.value = error.message;
      if (edit) editReset.value++;
      syncPending.value = true;
      await refresh();
    } finally {
      if (ticket === generation) {
        savingSelection.value = false;
        if (visible.value && state.value?.Active) polling.start();
      }
    }
  }

  function setProperty(name, value) {
    return write(() => setOptimizerProperty(api, state.value, name, value), { edit: true });
  }

  const setSource = (index, relativePath) =>
    write(() => api.setSource(index, relativePath, state.value.Revision), { edit: true });
  const runCommand = (name) => {
    if (canRun(name)) return write(() => api.runCommand(name, state.value.Revision));
  };
  const endSession = () => write(() => api.end(state.value?.Revision), { end: true });
  const answer = (agreed) => {
    if (pending.value)
      return write(() => api.confirm(pending.value.Id, agreed, state.value.Revision));
  };

  function onDismiss() {
    if (busy.value || locked.value || !state.value) emit('close');
    else endSession();
  }

  function stop() {
    generation++;
    listGeneration++;
    polling.stop();
  }

  watch(visible, (show) => (show ? open() : stop()), { immediate: true });

  onBeforeUnmount(stop);

  return {
    state,
    step,
    busy,
    pending,
    locked,
    editReset,
    savedRuns,
    loadingRuns,
    runListFailed,
    loadSavedRuns,
    canStart,
    canRun,
    notice,
    errorText,
    setProperty,
    setSource,
    runCommand,
    endSession,
    answer,
    onDismiss,
  };
}
