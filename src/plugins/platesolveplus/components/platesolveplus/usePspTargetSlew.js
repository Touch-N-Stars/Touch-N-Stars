// "Target + Solve": slews to the target and lets PlateSolvePlus center it, but only once the mount
// has really arrived. Everything else - a refused or failed slew, a stop, no answer - ends here with
// a message, because centering would otherwise start from an unknown position.
import { ref } from 'vue';
import i18n from '@/i18n';
import { useFramingStore } from '@/store/framingStore';
import { useToastStore } from '@/store/toastStore';
import { isBackendRefusal, toastBackendError } from '@/utils/backendErrors';

export function usePspTargetSlew({ progress, resetProgress, center, pushLog }) {
  const framingStore = useFramingStore();
  const toastStore = useToastStore();
  const { t } = i18n.global;
  // From the slew request until PlateSolvePlus has taken over
  const slewing = ref(false);

  function reportFailure(response) {
    if (isBackendRefusal(response)) {
      toastBackendError(response, 'components.backendErrors.mountSlew');
      return;
    }
    // No answer, a dropped request or one without a result: nobody knows where the mount is.
    showNote('error', 'components.deviceProblem.steps.noAnswer');
  }

  function showNote(type, messageKey) {
    toastStore.showToast({
      type,
      title: t('plugins.platesolveplus.buttons.target_solve'),
      message: t(messageKey),
    });
  }

  /** Resolves to whether the centering was started. */
  async function slewAndCenter(target) {
    if (!target || slewing.value || framingStore.isSlewingAndCentering || framingStore.isSlewing) {
      return false;
    }
    slewing.value = true;
    try {
      progress.action = 'slew';
      progress.stage = 'running';
      progress.message = t('plugins.platesolveplus.progress.pill.slewing_to_target');
      progress.percent = 5;

      const { slewStops } = framingStore;
      const response = await framingStore.slewAndCenterRotate(
        target.raDeg,
        target.decDeg,
        false,
        false
      );
      // Checked first: NINA answers a stopped slew with Success true or false
      const stopped = framingStore.slewStops !== slewStops;
      if (stopped || response?.Success !== true) {
        resetProgress();
        pushLog('Slew to target did not finish, not centering', {
          stopped,
          error: response?.Error || null,
        });
        if (stopped) showNote('warning', 'components.secureObservatory.result.cancelled');
        else reportFailure(response);
        return false;
      }
      await center();
      return true;
    } finally {
      slewing.value = false;
    }
  }

  return { slewing, slewAndCenter };
}
