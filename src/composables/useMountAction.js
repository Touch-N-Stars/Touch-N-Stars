import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import apiService from '@/services/apiService';
import { useToastStore } from '@/store/toastStore';
import { useHaptics } from '@/composables/useHaptics';
import { reportBackendRefusal } from '@/utils/backendErrors';

const GLOW_MS = 1000;

/**
 * One command button of the mount (park, unpark, home, set park position): asks first when
 * `confirm` is given, reports a refusal with the backend's reason and lights up on success.
 * @param {string} action path segment of /equipment/mount/<action>
 * @param {object} options
 * @param {string} options.errorKey title of the toast when the backend refuses
 * @param {{ title: string, message: string, button: string }} [options.confirm] locale keys
 */
export function useMountAction(action, { errorKey, confirm = null }) {
  const { t } = useI18n();
  const toastStore = useToastStore();
  const { notifySuccess, notifyError } = useHaptics();
  const statusClass = ref('');

  async function run() {
    if (confirm) {
      const confirmed = await toastStore.showConfirmation(
        t(confirm.title),
        t(confirm.message),
        t(confirm.button),
        t('common.cancel')
      );
      if (!confirmed) return;
    }

    const response = await apiService.mountAction(action);
    if (reportBackendRefusal(response, errorKey)) {
      statusClass.value = 'glow-red';
      notifyError();
    } else if (response?.Success) {
      statusClass.value = 'glow-green';
      notifySuccess();
    }
    setTimeout(() => {
      statusClass.value = '';
    }, GLOW_MS);
  }

  return { run, statusClass };
}
