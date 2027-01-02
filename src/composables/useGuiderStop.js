import { useI18n } from 'vue-i18n';
import { useSequenceStore } from '@/store/sequenceStore';
import { useToastStore } from '@/store/toastStore';
import { isGuidingActive } from '@/utils/guiderActions';

/** The question before a stop, asked only where a stray tap costs pictures: during a sequence. */
export function useGuiderStop() {
  const { t } = useI18n();
  const sequenceStore = useSequenceStore();
  const toastStore = useToastStore();

  /** Resolves true when the guider may be stopped. */
  async function mayStop(state) {
    if (!sequenceStore.sequenceRunning || !isGuidingActive(state)) return true;
    return toastStore.showConfirmation(
      t('components.guider.native.controls.confirmStopTitle'),
      t('components.guider.native.controls.confirmStop'),
      t('components.guider.stop'),
      t('common.cancel')
    );
  }

  return { mayStop };
}
