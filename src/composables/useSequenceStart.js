// "Start sequence" with the check of the rig before it, shared by the sequence page and the
// overview. Render SequencePreflightDialog with preflightWarnings and answerPreflight, and
// disable the button while `starting`.
import { onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import apiService from '@/services/apiService';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useToastStore } from '@/store/toastStore';
import { reportBackendRefusal, toastBackendError } from '@/utils/backendErrors';
import { useSequencePreflight } from '@/composables/useSequencePreflight';
import { useSimpleMode } from '@/composables/useSimpleMode';

export function useSequenceStart() {
  const { t } = useI18n();
  const sequenceStore = useSequenceStore();
  const sequenceV2Store = useSequenceV2Store();
  const toastStore = useToastStore();
  const { active: simpleModeActive } = useSimpleMode();
  const { preflightWarnings, answerPreflight, confirmPreflight } = useSequencePreflight();

  // From the tap until the backend has answered: the checks before the start take a while on a slow
  // connection, and a second tap would send a second start.
  const starting = ref(false);
  let left = false;
  onBeforeUnmount(() => (left = true));

  async function startSequence() {
    if (starting.value) return;
    starting.value = true;
    try {
      await checkAndStart();
    } finally {
      starting.value = false;
    }
  }

  async function checkAndStart() {
    // sequence/json (sequenceInfo) carries no FullTypeName, so the preflight could not see a
    // Cool Camera / Unpark / Start Guiding item there. The plugin's V2 tree carries the types.
    if (!sequenceV2Store.isFetching()) await sequenceV2Store.fetchStatusUpdate().catch(() => {});
    const preflightTree = sequenceV2Store.loaded
      ? sequenceV2Store.data
      : sequenceStore.sequenceInfo;
    if (!(await confirmPreflight(preflightTree))) return;
    // The simple mode's plan has to slew, guide and park again on a second start
    if (simpleModeActive.value && !(await sequenceV2Store.rearmPlan())) {
      toastBackendError(null, 'components.backendErrors.sequenceStart');
      return;
    }
    // Nothing starts behind the user's back once the page is closed
    if (left) return;
    console.log('Starting sequence');
    sequenceStore.setSequenceRunning(true);
    try {
      const data = await apiService.sequenceAction('start');
      console.log('Response:', data);
      // The status poll corrects the optimistic flag either way; reset it at once on a refusal.
      if (reportBackendRefusal(data, 'components.backendErrors.sequenceStart')) {
        sequenceStore.setSequenceRunning(false);
        return;
      }
      // Stopped before it ran, or nobody knows
      if (data?.Success === false) sequenceStore.setSequenceRunning(false);
      await sequenceStore.getSequenceInfo();
    } catch (error) {
      console.log('Error:', error);
      sequenceStore.setSequenceRunning(false);
      toastStore.showToast({
        type: 'error',
        title: t('components.rigChecks.startFailed'),
        message: String(error?.message || error),
      });
    }
  }

  return { preflightWarnings, answerPreflight, starting, startSequence };
}
